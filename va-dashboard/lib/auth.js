import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import { getStore } from './store.js';
import { COOKIE, makeToken, readToken } from './token.js';
export { COOKIE, makeToken, readToken };

// ---- password hashing (scrypt) ----
export function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const h = crypto.scryptSync(pw, salt, 64);
  return `scrypt$${salt.toString('hex')}$${h.toString('hex')}`;
}
export function verifyPassword(pw, stored) {
  try {
    const [alg, salt, hash] = stored.split('$');
    if (alg !== 'scrypt') return false;
    const h = crypto.scryptSync(pw, Buffer.from(salt, 'hex'), 64);
    return crypto.timingSafeEqual(h, Buffer.from(hash, 'hex'));
  } catch { return false; }
}
const digest = (s) => crypto.createHash('sha256').update(String(s)).digest();
export function checkAdmin(username, password) {
  const u = process.env.ADMIN_USERNAME, p = process.env.ADMIN_PASSWORD;
  if (!u || !p) return false;
  const okU = crypto.timingSafeEqual(digest(String(username).trim().toLowerCase()), digest(u.trim().toLowerCase()));
  const okP = crypto.timingSafeEqual(digest(password), digest(p));
  return okU && okP;
}
export const adminUsername = () => (process.env.ADMIN_USERNAME || '').trim().toLowerCase();

export const publicUser = (u) => ({ id: u.id, vaId: u.vaId, name: u.name, username: u.username, role: u.role });

// Current session -> { id, role, name, username, vaId } or null. VA must still exist and be active.
export async function getSession() {
  const jar = await cookies();
  const p = readToken(jar.get(COOKIE)?.value);
  if (!p) return null;
  if (p.role === 'admin') {
    if (!process.env.ADMIN_USERNAME) return null;
    return { id: 'admin', role: 'admin', name: process.env.ADMIN_NAME || 'KemJ', username: adminUsername(), vaId: null };
  }
  const u = await getStore().hget('users', p.sub);
  if (!u || u.status !== 'active') return null;
  return { id: u.id, role: 'va', name: u.name, username: u.username, vaId: u.vaId };
}
