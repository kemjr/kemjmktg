import { route, json } from '@/lib/api.js';
import { listEntries, presentEntry } from '@/lib/time-api.js';
import { inRange } from '@/lib/time.js';

// VAs always get only their own entries; admin may filter by userId.
export const GET = route({}, async ({ session, url }) => {
  const q = url.searchParams;
  const userId = session.role === 'va' ? session.id : q.get('userId') || undefined;
  const entries = await listEntries({ userId, from: q.get('from') || '', to: q.get('to') || '' }, inRange);
  return json({ entries: entries.map((e) => presentEntry(e, session)) });
});
