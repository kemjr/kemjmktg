// Team Chat storage: a capped Redis list of messages plus a version counter the UI polls cheaply.
import crypto from 'node:crypto';
import { getStore, newId } from './store.js';

export const MAX_MESSAGES = 1000;
export const MAX_LEN = 2000;
const LIST = 'chat:messages', VER = 'chat:ver';

export async function addMessage(m) {
  const s = getStore();
  const msg = { id: newId(), at: new Date().toISOString(), ...m };
  await s.rpush(LIST, msg);
  await s.ltrim(LIST, -MAX_MESSAGES, -1);
  await s.incr(VER);
  return msg;
}
export async function chatVersion() { return Number((await getStore().get(VER)) || 0); }
export async function recentMessages(n = 200) { return getStore().lrange(LIST, -n, -1); }

// What a browser gets: no internal Telegram ids.
export const presentMessage = (m, session) => ({
  id: m.id, at: m.at, source: m.source, name: m.name, vaId: m.vaId || null, role: m.role || null,
  mine: !!session && !!m.userId && m.userId === session.id, text: m.text, tg: m.tg || null, topic: m.topic || null,
});

// ---- Telegram account linking ----
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const LINK_TTL = 15 * 60;
export function makeCode(len = 6) {
  const b = crypto.randomBytes(len);
  return [...b].map((x) => ALPHABET[x % ALPHABET.length]).join('');
}
export async function createLinkCode(user) {
  const code = makeCode();
  const exp = Date.now() + LINK_TTL * 1000;
  const s = getStore();
  await s.set(`tg:code:${code}`, { userId: user.id, exp });
  await s.expire(`tg:code:${code}`, LINK_TTL);
  return { code, expiresAt: new Date(exp).toISOString() };
}
// Consume a code. Returns the dashboard userId or null (unknown/expired). One-time.
export async function consumeLinkCode(code) {
  const s = getStore();
  const k = `tg:code:${code}`;
  const v = await s.get(k);
  if (!v) return null;
  await s.del(k);
  return v.exp > Date.now() ? v.userId : null;
}
// tg:links  telegramUserId -> { tgId, userId, tgName, tgUsername, linkedAt }
// tg:linkof dashboard userId -> telegramUserId   (one Telegram account per dashboard user)
export async function saveLink(userId, from, tgName) {
  const s = getStore();
  const tgId = String(from.id);
  const prevTg = await s.hget('tg:linkof', userId);
  if (prevTg && prevTg !== tgId) await s.hdel('tg:links', prevTg);
  const prevUser = await s.hget('tg:links', tgId);
  if (prevUser && prevUser.userId !== userId) await s.hdel('tg:linkof', prevUser.userId);
  const link = { tgId, userId, tgName, tgUsername: from.username || null, linkedAt: new Date().toISOString() };
  await s.hset('tg:links', tgId, link);
  await s.hset('tg:linkof', userId, tgId);
  return link;
}
export async function removeLink(tgId) {
  const s = getStore();
  const l = await s.hget('tg:links', String(tgId));
  if (!l) return false;
  await s.hdel('tg:links', String(tgId));
  await s.hdel('tg:linkof', l.userId);
  return true;
}
// Who is this dashboard user (for labels)? admin -> "KemJ (Admin)", VA -> name + VA ID.
export function senderLabel(u) {
  return u.role === 'admin' || u.id === 'admin'
    ? { name: `${u.name} (Admin)`, vaId: null, role: 'admin' }
    : { name: u.name, vaId: u.vaId, role: 'va' };
}
