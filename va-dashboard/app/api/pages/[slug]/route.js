import { route, json, HttpError, str, safeUrl } from '@/lib/api.js';
import { getStore } from '@/lib/store.js';

const PAGE_SLUGS = ['start-here', 'spark-spy', 'business-center', 'clip-library', 'background-videos', 'telegram', 'day-off'];
const ok = (slug) => { if (!PAGE_SLUGS.includes(slug)) throw new HttpError(404, 'Unknown page'); };

export const GET = route({ auth: 'admin' }, async ({ params }) => {
  ok(params.slug);
  return json({ page: (await getStore().hget('pages', params.slug)) || { slug: params.slug, content: '', link: '' } });
});
export const PUT = route({ auth: 'admin' }, async ({ params, body, session }) => {
  ok(params.slug);
  const page = { slug: params.slug, content: str(body.content, 50000), link: safeUrl(body.link), updatedAt: new Date().toISOString(), updatedBy: session.name };
  await getStore().hset('pages', params.slug, page);
  return json({ page });
});
