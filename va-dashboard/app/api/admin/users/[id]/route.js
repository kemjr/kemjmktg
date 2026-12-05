import { route, json, bad, HttpError, str } from '@/lib/api.js';
import { getStore } from '@/lib/store.js';
import { adminUsername, hashPassword } from '@/lib/auth.js';
import { strip, cleanProfile, cleanUsername, usernameTaken, genPassword } from '@/lib/users.js';

export const PATCH = route({ auth: 'admin' }, async ({ params, body }) => {
  const s = getStore();
  const u = await s.hget('users', params.id);
  if (!u) throw new HttpError(404, 'Not found');
  Object.assign(u, cleanProfile(body, true));
  if (body.username !== undefined) {
    const un = cleanUsername(body.username);
    if (un === adminUsername()) bad('That username is reserved');
    if (await usernameTaken(un, u.id)) bad('Username already exists');
    u.username = un;
  }
  if (body.status !== undefined) {
    if (!['active', 'inactive'].includes(body.status)) bad('Bad status');
    u.status = body.status;
  }
  let tempPassword;
  if (body.resetPassword) {
    const pw = str(body.newPassword, 200);
    if (pw && pw.length < 8) bad('Password must be at least 8 characters');
    tempPassword = pw ? undefined : genPassword();
    u.passwordHash = hashPassword(pw || tempPassword);
  }
  await s.hset('users', u.id, u);
  return json({ user: strip(u), tempPassword });
});
