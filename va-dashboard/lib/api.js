import { NextResponse } from 'next/server';
import { getSession } from './auth.js';

export class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
export const json = (data, status = 200) => NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store' } });

// Wrap a route handler: auth + role check + CSRF origin check + error mapping.
export function route(opts, fn) {
  const { auth = 'user' } = opts; // 'public' | 'user' | 'admin'
  return async (req, ctx) => {
    try {
      if (!['GET', 'HEAD'].includes(req.method)) {
        const origin = req.headers.get('origin');
        if (origin && new URL(origin).host !== req.headers.get('host')) throw new HttpError(403, 'Bad origin');
      }
      let session = null;
      if (auth !== 'public') {
        session = await getSession();
        if (!session) throw new HttpError(401, 'Not signed in');
        if (auth === 'admin' && session.role !== 'admin') throw new HttpError(403, 'Admin only');
      }
      const params = ctx?.params ? await ctx.params : {};
      let body = null;
      if (!['GET', 'HEAD', 'DELETE'].includes(req.method)) {
        try { body = await req.json(); } catch { body = {}; }
      }
      return await fn({ req, session, params, body: body || {}, url: new URL(req.url) });
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message }, e.status);
      console.error('API error', req.method, req.url, e?.message);
      return json({ error: e?.message?.includes('Redis') ? e.message : 'Server error' }, 500);
    }
  };
}
export const str = (v, max = 500) => (v === undefined || v === null ? '' : String(v).trim().slice(0, max));
export const bad = (msg) => { throw new HttpError(400, msg); };
export const safeUrl = (v) => {
  const s = str(v, 2000);
  if (!s) return '';
  if (/^https?:\/\//i.test(s)) return s;
  bad('Links must start with http:// or https://');
};
