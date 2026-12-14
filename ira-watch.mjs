import { IRA_DB, rtdb, sendPush, shopIdToken } from './shared/fb.mjs';

export const config = { schedule: '* * * * *' };

const ST = { Pending: 'পেন্ডিং', Processing: 'প্রক্রিয়াধীন', Shipped: 'শিপড', Delivered: 'ডেলিভার্ড', Cancelled: 'ক্যান্সেল', Paid: 'পেইড', Rejected: 'রিজেক্টেড', 'Pending Verification': 'যাচাই বাকি' };
const bn = (s) => ST[s] || s || '-';
const taka = (n) => '৳' + (Number(n) || 0);
const list = (v) => Object.keys(v || {}).filter(k => v[k] && typeof v[k] === 'object').map(k => ({ ...v[k], _k: k }));

async function getOrders(R) {
  let r = await R('orders', { query: 'orderBy=%22createdAt%22&limitToLast=80' });
  if (!r.ok) r = await R('orders');
  return r;
}

async function watchShop(uid, shop) {
  const url = shop.databaseURL;
  const dev = await rtdb(IRA_DB, `iraPush/devices/${uid}`);
  const devices = Object.entries(dev.data || {});
  if (!devices.length) return;

  const auth = await shopIdToken(shop.apiKey, shop.refreshToken);
  if (!auth) return;
  const R = (p, o = {}) => rtdb(url, p, { ...o, auth });
  const [o, rs, wd, pk] = await Promise.all([
    getOrders(R), R('resellers'), R('resellerWithdrawals'), R('products', { query: 'shallow=true' })
  ]);
  if (!o.ok || !rs.ok || !wd.ok || !pk.ok) return; // অনুমতি নেই বা সমস্যা: স্টেট বদলাবে না

  const orders = {}; list(o.data).forEach(x => { orders[x._k] = { s: x.status || '', p: x.paymentStatus || '' }; });
  const resellers = {}; list(rs.data).forEach(x => { resellers[x._k] = x.status || ''; });
  const wds = {}; Object.keys(wd.data || {}).forEach(u => Object.keys(wd.data[u] || {}).forEach(id => { wds[u + '_' + id] = 1; }));
  const prods = {}; Object.keys(pk.data || {}).forEach(k => { prods[k] = 1; });
  const snap = { orders, resellers, wds, prods, at: Date.now() };

  const stRes = await rtdb(IRA_DB, `iraPush/state/${uid}`);
  const old = stRes.data;
  if (!old) { await rtdb(IRA_DB, `iraPush/state/${uid}`, { method: 'PUT', body: snap }); return; }

  const ev = [];
  const oo = old.orders || {};
  list(o.data).forEach(x => {
    const id = x.id || x._k, was = oo[x._k];
    if (!was) ev.push(['🛒 নতুন অর্ডার এসেছে', `${x.customerName || 'গ্রাহক'} • ${taka(x.total)} • #${id}`]);
    else {
      if ((was.s || '') !== (x.status || '')) ev.push(['🔄 অর্ডারের স্ট্যাটাস বদলেছে', `#${id}: ${bn(was.s)} → ${bn(x.status)}`]);
      if ((was.p || '') !== (x.paymentStatus || '')) ev.push(['💰 পেমেন্ট আপডেট', `#${id} • ${taka(x.total)} • ${bn(x.paymentStatus)}`]);
    }
  });
  const orr = old.resellers || {};
  list(rs.data).forEach(x => { if (!(x._k in orr) || (orr[x._k] !== 'pending' && x.status === 'pending')) { if (x.status === 'pending') ev.push(['🤝 নতুন রিসেলার আবেদন', `${x.name || ''} • ${x.shopName || ''}`]); } });
  const ow = old.wds || {};
  Object.keys(wd.data || {}).forEach(u => Object.keys(wd.data[u] || {}).forEach(id => {
    const x = wd.data[u][id]; if (!x || typeof x !== 'object' || (u + '_' + id) in ow) return;
    ev.push(['💸 উইথড্র রিকোয়েস্ট', `${x.name || x.shopName || ''} • ${taka(x.amount)} • ${x.method || ''}`]);
  }));
  const op = old.prods || {};
  for (const k of Object.keys(prods)) {
    if (k in op) continue;
    const p = await R(`products/${k}/name`);
    ev.push(['📦 নতুন প্রোডাক্ট যোগ হয়েছে', (p.data && String(p.data)) || k]);
  }

  await rtdb(IRA_DB, `iraPush/state/${uid}`, { method: 'PUT', body: snap });
  if (!ev.length) return;

  const send = ev.length > 6 ? [...ev.slice(0, 5), ['🔔 আরও খবর আছে', `আরও ${ev.length - 5}টি আপডেট এসেছে`]] : ev;
  for (const [key, d] of devices) {
    for (const [t, b] of send) {
      const r = await sendPush(d.token, t, b);
      if (r === 'dead') { await rtdb(IRA_DB, `iraPush/devices/${uid}/${key}`, { method: 'DELETE' }); break; }
    }
  }
}

export default async () => {
  const s = await rtdb(IRA_DB, 'iraPush/shops');
  const shops = s.data || {};
  for (const uid of Object.keys(shops)) {
    try { await watchShop(uid, shops[uid]); } catch (e) { console.log('watch fail', uid, e.message); }
  }
};
