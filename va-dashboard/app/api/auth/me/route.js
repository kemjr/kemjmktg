import { route, json } from '@/lib/api.js';
import { getStore } from '@/lib/store.js';

export const GET = route({}, async ({ session }) => {
  const user = { id: session.id, role: session.role, name: session.name, username: session.username, vaId: session.vaId };
  if (session.role !== 'admin') return json({ user });
  return json({ user, storeKind: getStore().kind });
});
