import { IRA_API_KEY, rtdb, IRA_DB, lookupUid, tokenKey, okDbUrl } from './shared/fb.mjs';

const H = { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Allow-Methods': 'POST,OPTIONS' };
const res = (code, obj) => new Response(JSON.stringify(obj), { status: code, headers: H });

export default async (req) => {
  if (req.method === 'OPTIONS') return new Response('', { status: 204, headers: H });
  if (req.method !== 'POST') return res(405, { ok: false });
  let b; try { b = await req.json(); } catch (_) { return res(400, { ok: false }); }
  try {
    const uid = b.idToken ? await lookupUid(IRA_API_KEY, b.idToken) : '';
    if (!uid) return res(401, { ok: false, error: 'login' });

    if (b.action === 'device') {
      if (!b.token || String(b.token).length < 50) return res(400, { ok: false });
      await rtdb(IRA_DB, `iraPush/devices/${uid}/${tokenKey(b.token)}`, { method: 'PUT', body: { token: b.token, at: Date.now() } });
      return res(200, { ok: true });
    }

    if (b.action === 'shop') {
      if (!okDbUrl(b.databaseURL) || !b.shopApiKey || !b.shopIdToken || !b.shopRefreshToken) return res(400, { ok: false });
      const shopUid = await lookupUid(b.shopApiKey, b.shopIdToken);
      if (!shopUid) return res(401, { ok: false, error: 'shop-login' });
      // প্রমাণ: এই ব্যক্তি সত্যিই ওই দোকানের অ্যাডমিন কি না (নিজের টোকেন দিয়ে)
      const a = await fetch(`${b.databaseURL.replace(/\/$/, '')}/admins/${shopUid}.json?auth=${encodeURIComponent(b.shopIdToken)}`);
      const isAdmin = a.ok && (await a.json());
      if (!isAdmin) return res(403, { ok: false, error: 'not-admin' });
      await rtdb(IRA_DB, `iraPush/shops/${uid}`, { method: 'PUT', body: { databaseURL: b.databaseURL.replace(/\/$/, ''), apiKey: b.shopApiKey, refreshToken: b.shopRefreshToken, at: Date.now() } });
      return res(200, { ok: true });
    }

    if (b.action === 'unshop') {
      await rtdb(IRA_DB, `iraPush/shops/${uid}`, { method: 'DELETE' });
      await rtdb(IRA_DB, `iraPush/state/${uid}`, { method: 'DELETE' });
      return res(200, { ok: true });
    }
    return res(400, { ok: false });
  } catch (e) {
    return res(500, { ok: false, error: String(e.message || e) });
  }
};
