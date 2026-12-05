import { route, json, HttpError } from '@/lib/api.js';
import { getStore, newId } from '@/lib/store.js';
import { COLLECTIONS, presentItem } from '@/lib/collections.js';

const get = (c) => COLLECTIONS[c] || (() => { throw new HttpError(404, 'Unknown collection'); })();

export const GET = route({}, async ({ params, session }) => {
  const c = get(params.coll);
  if (c.read === 'admin' && session.role !== 'admin') throw new HttpError(403, 'Admin only');
  const items = Object.values(await getStore().hgetall(c.key));
  items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return json({ items: items.map((i) => presentItem(i, session)) });
});
export const POST = route({}, async ({ params, session, body }) => {
  const c = get(params.coll);
  if ((c.write === 'admin' || c.read === 'admin') && session.role !== 'admin') throw new HttpError(403, 'Admin only');
  const item = { id: newId(), ...c.clean(body), addedBy: session.name, addedById: session.id, createdAt: new Date().toISOString() };
  await getStore().hset(c.key, item.id, item);
  return json({ item: presentItem(item, session) }, 201);
});
