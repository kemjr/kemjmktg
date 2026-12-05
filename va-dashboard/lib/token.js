import crypto from 'node:crypto';

export const COOKIE = 'va_session';
export const MAX_AGE = 60 * 60 * 24 * 7;

// Shared by the Node proxy and the app. In production SESSION_SECRET is required.
// The dev fallback is a fixed local-only string so the proxy and the app sign the same way.
const DEV_FALLBACK = 'dev-only-local-session-secret';

export function sessionSecret() {
  const s = process.env.SESSION_SECRET;
  if (s && s.length >= 16) return s;
  if (process.env.VERCEL || process.env.NODE_ENV === 'production') throw new Error('SESSION_SECRET is not set (min 16 chars).');
  return DEV_FALLBACK;
}

const b64 = (b) => Buffer.from(b).toString('base64url');
const sign = (data) => crypto.createHmac('sha256', sessionSecret()).update(data).digest('base64url');

export function makeToken(payload) {
  const body = b64(JSON.stringify({ ...payload, exp: Math.floor(Date.now() / 1000) + MAX_AGE }));
  return `${body}.${sign(body)}`;
}
export function readToken(tok) {
  if (!tok || !tok.includes('.')) return null;
  const [body, sig] = tok.split('.');
  const expect = sign(body);
  const a = Buffer.from(sig), b = Buffer.from(expect);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString());
    return p.exp > Date.now() / 1000 ? p : null;
  } catch { return null; }
}
