import { route, json } from '@/lib/api.js';
import { getStore } from '@/lib/store.js';
import { adminUsername } from '@/lib/auth.js';
import { strip, createUser } from '@/lib/users.js';

export const GET = route({ auth: 'admin' }, async () => {
  const users = Object.values(await getStore().hgetall('users')).map(strip);
  users.sort((a, b) => a.vaId.localeCompare(b.vaId));
  return json({ users });
});
export const POST = route({ auth: 'admin' }, async ({ body }) => json(await createUser(body, adminUsername()), 201));
