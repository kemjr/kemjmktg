import { route, json } from '@/lib/api.js';
import { getStore } from '@/lib/store.js';
import { presentEntry } from '@/lib/time-api.js';

export const GET = route({}, async ({ session }) => {
  const s = getStore();
  let open = null;
  if (session.role === 'va') {
    const ptr = await s.get(`open:${session.id}`);
    const e = ptr && (await s.hget('entries', ptr));
    open = e && !e.out ? presentEntry(e, session) : null;
    const u = await s.hget('users', session.id);
    if (u && (!u.lastSeenAt || Date.now() - Date.parse(u.lastSeenAt) > 60000)) { u.lastSeenAt = new Date().toISOString(); await s.hset('users', u.id, u); }
  }
  return json({ open, now: new Date().toISOString() });
});
