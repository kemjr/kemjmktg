import { NextResponse } from 'next/server';
import { route } from '@/lib/api.js';
import { COOKIE } from '@/lib/auth.js';

export const POST = route({ auth: 'public' }, async () => {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(COOKIE, '', { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 0 });
  return res;
});
