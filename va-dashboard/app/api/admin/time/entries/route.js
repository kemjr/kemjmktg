import { route, json, bad, HttpError } from '@/lib/api.js';
import { getStore, newId } from '@/lib/store.js';
import { cleanTimes } from '@/lib/time-api.js';

export const POST = route({ auth: 'admin' }, async ({ body }) => {
  const s = getStore();
  const u = await s.hget('users', body.userId);
  if (!u) throw new HttpError(404, 'VA not found');
  const t = cleanTimes(body);
  const id = newId();
  if (!t.out) {
    if (!(await s.setnx(`open:${u.id}`, id))) throw new HttpError(409, 'That VA is already clocked in');
  }
  const entry = { id, userId: u.id, ...t, editedBy: 'admin', note: String(body.note || '').slice(0, 300) };
  await s.hset('entries', id, entry);
  return json({ entry }, 201);
});
