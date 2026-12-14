import crypto from 'node:crypto';

export const IRA_DB = process.env.IRA_DB_URL || 'https://ira-ai-824e7-default-rtdb.firebaseio.com';
export const IRA_PROJECT = process.env.IRA_PROJECT_ID || 'ira-ai-824e7';
export const IRA_API_KEY = process.env.IRA_API_KEY || 'AIzaSyBm_EpD3SbCangSJcrpLc2NSjGKmyTL6ts';
export const SA_EMAIL = process.env.SA_CLIENT_EMAIL || '';
const SA_KEY = (process.env.SA_PRIVATE_KEY || '').replace(/\\n/g, '\n');

let cache = { t: '', exp: 0 };
const b64 = (s) => Buffer.from(s).toString('base64url');

export async function accessToken() {
  const now = Math.floor(Date.now() / 1000);
  if (cache.t && cache.exp > now + 60) return cache.t;
  const head = b64(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = b64(JSON.stringify({
    iss: SA_EMAIL,
    scope: 'https://www.googleapis.com/auth/firebase.database https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600
  }));
  const sig = crypto.createSign('RSA-SHA256').update(head + '.' + claim).sign(SA_KEY).toString('base64url');
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: head + '.' + claim + '.' + sig })
  });
  const j = await r.json();
  if (!j.access_token) throw new Error('token error: ' + JSON.stringify(j));
  cache = { t: j.access_token, exp: now + 3500 };
  return cache.t;
}

// Realtime Database REST. Returns { ok, status, data }
export async function rtdb(base, path, { method = 'GET', body, query = '', auth = '' } = {}) {
  const cred = auth ? 'auth=' + encodeURIComponent(auth) : 'access_token=' + await accessToken();
  const url = `${base.replace(/\/$/, '')}/${path}.json?${cred}${query ? '&' + query : ''}`;
  const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  let data = null; try { data = await r.json(); } catch (_) {}
  return { ok: r.ok, status: r.status, data };
}

// ইরায় অ্যাডমিন লগইনের refresh token দিয়ে দোকানের ডাটাবেসে অ্যাডমিন হিসেবে ঢোকার টোকেন
export async function shopIdToken(apiKey, refreshToken) {
  const r = await fetch(`https://securetoken.googleapis.com/v1/token?key=${encodeURIComponent(apiKey)}`, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refreshToken })
  });
  const j = await r.json();
  return j.id_token || '';
}

export async function lookupUid(apiKey, idToken) {
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken })
  });
  const j = await r.json();
  return (j.users && j.users[0] && j.users[0].localId) || '';
}

export const tokenKey = (t) => crypto.createHash('sha1').update(t).digest('hex');

// returns 'ok' | 'dead' | 'fail'
export async function sendPush(token, title, body) {
  const tk = await accessToken();
  const r = await fetch(`https://fcm.googleapis.com/v1/projects/${IRA_PROJECT}/messages:send`, {
    method: 'POST', headers: { Authorization: 'Bearer ' + tk, 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: { token, notification: { title, body }, webpush: { headers: { Urgency: 'high' }, fcm_options: { link: '/' } } } })
  });
  if (r.ok) return 'ok';
  const t = await r.text();
  return (r.status === 404 || /UNREGISTERED|INVALID_ARGUMENT/.test(t)) ? 'dead' : 'fail';
}

export const okDbUrl = (u) => { try { const x = new URL(u); return x.protocol === 'https:' && /(firebaseio\.com|firebasedatabase\.app)$/.test(x.hostname); } catch (_) { return false; } };
