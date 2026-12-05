import { route, json, HttpError } from '@/lib/api.js';
import { getStore, newId } from '@/lib/store.js';
import { presentEntry } from '@/lib/time-api.js';

export const POST = route({}, async ({ session, body }) => {
  if (session.role !== 'va') throw new HttpError(403, 'Only VAs clock in and out');
  const s = getStore();
  const key = `open:${session.id}`;
  const now = new Date().toISOString();
  if (body.action === 'in') {
    const id = newId();
    let ok = await s.setnx(key, id);
    if (!ok) { // pointer exists: only a conflict if that entry really is open
      const ptr = await s.get(key);
      const e = ptr && (await s.hget('entries', ptr));
      if (e && !e.out) throw new HttpError(409, 'You are already clocked in');
      await s.set(key, id); ok = true; // stale pointer
    }
    const entry = { id, userId: session.id, in: now, out: null, editedBy: null };
    await s.hset('entries', id, entry);
    await touch(session.id);
    return json({ entry: presentEntry(entry, session) });
  }
  if (body.action === 'out') {
    const ptr = await s.get(key);
    const e = ptr && (await s.hget('entries', ptr));
    if (!e || e.out) { await s.del(key); throw new HttpError(409, 'You are not clocked in'); }
    e.out = now;
    await s.hset('entries', e.id, e);
    await s.del(key);
    await touch(session.id);
    return json({ entry: presentEntry(e, session) });
  }
  throw new HttpError(400, 'action must be in or out');
});

async function touch(id) {
  const s = getStore();
  const u = await s.hget('users', id);
  if (u) { u.lastSeenAt = new Date().toISOString(); await s.hset('users', id, u); }
}
