// Login wall + VA allow-list. Runs on the Node.js runtime (Next.js "proxy" convention).
import { NextResponse } from 'next/server';
import { COOKIE, readToken } from './lib/token.js';

const PUBLIC = new Set(['/login', '/api/auth/login', '/api/auth/logout', '/api/telegram/webhook']);
const VA_PAGES = new Set(['/', '/time-bank', '/spark-codes', '/winners', '/team-chat']);

function vaApiOk(p) {
  if (p.startsWith('/api/auth/')) return true;
  if (p === '/api/time/clock' || p === '/api/time/status' || p === '/api/time/entries') return true;
  if (p === '/api/chat' || p === '/api/chat/link') return true;
  if (p === '/api/c/spark' || p.startsWith('/api/c/spark/')) return true;
  if (p === '/api/c/winners' || p.startsWith('/api/c/winners/')) return true;
  return false;
}
function isAsset(p) {
  return p.startsWith('/_next') || p === '/favicon.ico' || p === '/robots.txt' || /\.(?:ico|png|jpe?g|gif|svg|webp|css|js|map|txt|woff2?)$/i.test(p);
}

export function proxy(req) {
  const { pathname } = req.nextUrl;
  if (isAsset(pathname)) return NextResponse.next();
  const token = readToken(req.cookies.get(COOKIE)?.value);
  const isApi = pathname.startsWith('/api/');
  const isPublic = PUBLIC.has(pathname);

  if (!token && !isPublic) {
    if (isApi) return NextResponse.json({ error: 'Not signed in' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
    const url = req.nextUrl.clone();
    url.pathname = '/login';
    url.search = '';
    return NextResponse.redirect(url);
  }

  if (token && token.role === 'va' && !isPublic) {
    if (isApi && !vaApiOk(pathname)) {
      return NextResponse.json({ error: 'Admin only' }, { status: 403, headers: { 'Cache-Control': 'no-store' } });
    }
    if (!isApi && !VA_PAGES.has(pathname)) {
      return new NextResponse('Not Found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
    }
  }
  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
