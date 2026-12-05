import { route, json, HttpError } from '@/lib/api.js';
import { getStore } from '@/lib/store.js';
import { cleanTimes } from '@/lib/time-api.js';

export const PATCH = route({ auth: 'admin' }, async ({ params, body }) => {
  const s = getStore();
  const e = await s.hget('entries', params.id);
  if (!e) throw new HttpError(404, 'Not found');
  const t = cleanTimes({ in: body.in ?? e.in, out: body.out === undefined ? e.out : body.out });
  if (!e.out && !t.out) { /* stays open */ }
  if (e.out && !t.out) throw new HttpError(400, 'Clock-out is required on a finished entry');
  Object.assign(e, t, { editedBy: 'admin', editedAt: new Date().toISOString() });
  if (body.note !== undefined) e.note = String(body.note).slice(0, 300);
  await s.hset('entries', e.id, e);
  if (e.out) { const ptr = await s.get(`open:${e.userId}`); if (ptr === e.id) await s.del(`open:${e.userId}`); }
  return json({ entry: e });
});
export const DELETE = route({ auth: 'admin' }, async ({ params }) => {
  const s = getStore();
  const e = await s.hget('entries', params.id);
  if (!e) throw new HttpError(404, 'Not found');
  await s.hdel('entries', e.id);
  const ptr = await s.get(`open:${e.userId}`);
  if (ptr === e.id) await s.del(`open:${e.userId}`);
  return json({ ok: true });
});
