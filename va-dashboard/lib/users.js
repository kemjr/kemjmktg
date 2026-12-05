import crypto from 'node:crypto';
import { getStore, newId } from './store.js';
import { hashPassword } from './auth.js';
import { bad, str } from './api.js';

export const strip = ({ passwordHash, ...u }) => u;
export const genPassword = () => crypto.randomBytes(9).toString('base64url');

export function cleanProfile(b, partial = false) {
  const o = {};
  const set = (k, v) => { if (!partial || b[k] !== undefined) o[k] = v; };
  set('name', str(b.name, 80)); if (!partial && !o.name) bad('Name is required');
  if (partial && b.name !== undefined && !o.name) bad('Name is required');
  set('jobRole', str(b.jobRole, 60) || 'VA');
  set('startDate', str(b.startDate, 10));
  if (o.startDate && !/^\d{4}-\d{2}-\d{2}$/.test(o.startDate)) bad('Start date must be YYYY-MM-DD');
  set('timezone', str(b.timezone, 60));
  set('notes', str(b.notes, 2000));
  if (!partial || b.payRate !== undefined) {
    const r = b.payRate === '' || b.payRate === null || b.payRate === undefined ? null : Number(b.payRate);
    if (r !== null && (isNaN(r) || r < 0 || r > 10000)) bad('Hourly rate must be a number ≥ 0');
    o.payRate = r === null ? null : Math.round(r * 100) / 100;
  }
  return o;
}
export async function usernameTaken(username, exceptId) {
  const users = Object.values(await getStore().hgetall('users'));
  return users.some((u) => u.username === username && u.id !== exceptId);
}
export function cleanUsername(v) {
  const u = str(v, 40).toLowerCase();
  if (!/^[a-z0-9._-]{3,40}$/.test(u)) bad('Username: 3–40 chars, letters, numbers, . _ -');
  return u;
}
export async function createUser(b, adminUsername) {
  const username = cleanUsername(b.username);
  if (username === adminUsername) bad('That username is reserved');
  if (await usernameTaken(username)) bad('Username already exists');
  const pw = str(b.password, 200);
  if (pw && pw.length < 8) bad('Password must be at least 8 characters');
  const temp = pw || genPassword();
  const n = await getStore().incr('vaCounter');
  const user = {
    id: newId(), vaId: 'VA-' + String(n).padStart(3, '0'), username, passwordHash: hashPassword(temp),
    status: 'active', createdAt: new Date().toISOString(), lastSeenAt: null, ...cleanProfile(b),
  };
  await getStore().hset('users', user.id, user);
  return { user: strip(user), tempPassword: pw ? undefined : temp };
}
