import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { route, str } from '@/lib/api.js';
import { getStore } from '@/lib/store.js';
import { COOKIE, makeToken, checkAdmin, adminUsername, verifyPassword } from '@/lib/auth.js';

export const POST = route({ auth: 'public' }, async ({ req, body }) => {
  const username = str(body.username, 100).toLowerCase();
  const password = String(body.password || '').slice(0, 200);
  let token = null;
  if (username && username === adminUsername()) {
    if (checkAdmin(username, password)) token = makeToken({ role: 'admin', sub: 'admin' });
  } else if (username) {
    const users = Object.values(await getStore().hgetall('users'));
    const u = users.find((x) => x.username === username);
    // always run a hash to keep timing similar
    const ok = verifyPassword(password, u?.passwordHash || 'scrypt$00$00');
    if (u && ok && u.status === 'active') {
      token = makeToken({ role: 'va', sub: u.id });
      u.lastSeenAt = new Date().toISOString();
      await getStore().hset('users', u.id, u);
    }
  }
  if (!token) {
    await new Promise((r) => setTimeout(r, 600));
    return NextResponse.json({ error: 'Invalid username or password' }, { status: 401 });
  }
  const res = NextResponse.json({ ok: true });
  const https = req.headers.get('x-forwarded-proto') === 'https' || new URL(req.url).protocol === 'https:';
  res.cookies.set(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: https, path: '/', maxAge: 60 * 60 * 24 * 7 });
  return res;
});
