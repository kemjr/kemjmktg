import { route, json } from '@/lib/api.js';
import { getStore } from '@/lib/store.js';
import { durationMs, todayKey } from '@/lib/time.js';
import { totalHours100 } from '@/lib/payroll.js';

export const GET = route({ auth: 'admin' }, async () => {
  const s = getStore();
  const [users, entries] = await Promise.all([s.hgetall('users'), s.hgetall('entries')]);
  const all = Object.values(entries);
  const now = Date.now();
  const rows = Object.values(users).map((u) => {
    const mine = all.filter((e) => e.userId === u.id).sort((a, b) => b.in.localeCompare(a.in));
    const open = mine.find((e) => !e.out) || null;
    const lastOut = mine.find((e) => e.out) || null;
    const lastEvent = [mine[0]?.in, lastOut?.out].filter(Boolean).sort().pop() || null;
    const lastSeen = [u.lastSeenAt, lastEvent].filter(Boolean).sort().pop() || null;
    return {
      id: u.id, vaId: u.vaId, name: u.name, accountStatus: u.status,
      clockedIn: !!open, since: open?.in || null, runningMs: open ? durationMs(open, now) : 0,
      lastClockOut: lastOut?.out || null, lastSeen,
    };
  }).sort((a, b) => Number(b.clockedIn) - Number(a.clockedIn) || a.vaId.localeCompare(b.vaId));
  const today = todayKey();
  return json({ now: new Date(now).toISOString(), rows, today, todayHours100: totalHours100(all, today, today), clockedInCount: rows.filter((r) => r.clockedIn).length });
});
