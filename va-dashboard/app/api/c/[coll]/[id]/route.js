import { route, json, HttpError } from '@/lib/api.js';
import { getStore } from '@/lib/store.js';
import { COLLECTIONS, presentItem } from '@/lib/collections.js';

async function load(params, session) {
  const c = COLLECTIONS[params.coll];
  if (!c) throw new HttpError(404, 'Unknown collection');
  if (c.read === 'admin' && session.role !== 'admin') throw new HttpError(403, 'Admin only');
  const item = await getStore().hget(c.key, params.id);
  if (!item) throw new HttpError(404, 'Not found');
  const allowed = session.role === 'admin' || (c.write === 'user' && item.addedById === session.id);
  if (!allowed) throw new HttpError(403, c.write === 'admin' ? 'Admin only' : 'You can only change your own entries');
  return { c, item };
}
export const PATCH = route({}, async ({ params, session, body }) => {
  const { c, item } = await load(params, session);
  const merged = { ...item, ...body };
  const clean = c.clean(merged, true);
  const next = { ...item, ...clean, updatedAt: new Date().toISOString() };
  await getStore().hset(c.key, item.id, next);
  return json({ item: presentItem(next, session) });
});
export const DELETE = route({}, async ({ params, session }) => {
  const { c, item } = await load(params, session);
  await getStore().hdel(c.key, item.id);
  return json({ ok: true });
});
