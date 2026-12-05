import { bad } from './api.js';
import { getStore } from './store.js';

export async function listEntries({ userId, from, to } = {}, inRange) {
  const s = getStore();
  const [raw, users] = await Promise.all([s.hgetall('entries'), s.hgetall('users')]);
  let list = Object.values(raw);
  if (userId) list = list.filter((e) => e.userId === userId);
  if (from || to) list = list.filter((e) => inRange(e, from, to));
  list.sort((a, b) => b.in.localeCompare(a.in));
  return list.map((e) => ({ ...e, name: users[e.userId]?.name || '(deleted)', vaId: users[e.userId]?.vaId || '' }));
}

export function cleanTimes(b) {
  const inn = Date.parse(b.in), out = b.out ? Date.parse(b.out) : null;
  if (isNaN(inn)) bad('Clock-in time is required');
  if (b.out && isNaN(out)) bad('Bad clock-out time');
  if (out !== null && out <= inn) bad('Clock-out must be after clock-in');
  if (out !== null && out - inn > 24 * 3600 * 1000 * 2) bad('Entry longer than 48h — check the dates');
  return { in: new Date(inn).toISOString(), out: out === null ? null : new Date(out).toISOString() };
}

export function presentEntry(e, session) {
  if (session.role === 'admin') {
    return { id: e.id, userId: e.userId, in: e.in, out: e.out, name: e.name, vaId: e.vaId, editedBy: e.editedBy || null, editedAt: e.editedAt || null, note: e.note || '' };
  }
  return { id: e.id, userId: e.userId, in: e.in, out: e.out, editedBy: e.editedBy || null };
}
