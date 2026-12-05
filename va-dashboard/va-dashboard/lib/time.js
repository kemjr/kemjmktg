// Time helpers. Everything is stored as UTC ISO strings and displayed in America/New_York.
export const TZ = 'America/New_York';

const dtf = new Intl.DateTimeFormat('en-US', { timeZone: TZ, month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
export function fmtDateTime(iso) { return iso ? dtf.format(new Date(iso)) : '—'; }
const df = new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
export function fmtDate(isoOrKey) {
  if (!isoOrKey) return '—';
  const d = /^\d{4}-\d{2}-\d{2}$/.test(isoOrKey) ? new Date(isoOrKey + 'T12:00:00Z') : new Date(isoOrKey);
  return /^\d{4}-\d{2}-\d{2}$/.test(isoOrKey) ? new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }).format(d) : df.format(d);
}
const keyFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
export function etDateKey(isoOrDate) { return keyFmt.format(new Date(isoOrDate)); }
export const todayKey = () => etDateKey(Date.now());

function parts(ts) {
  const p = {};
  for (const x of new Intl.DateTimeFormat('en-US', { timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(ts))) p[x.type] = x.value;
  return p;
}
function offsetMs(ts) {
  const p = parts(ts);
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - Math.floor(ts / 1000) * 1000;
}
// "2026-12-04T21:58" (New York wall time) -> UTC ISO
export function etLocalToISO(local) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(local || '');
  if (!m) return null;
  const t0 = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  let guess = t0 - offsetMs(t0);
  guess = t0 - offsetMs(guess);
  return new Date(guess).toISOString();
}
export function isoToEtLocal(iso) {
  if (!iso) return '';
  const p = parts(new Date(iso).getTime());
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

export function durationMs(e, now = Date.now()) {
  const a = Date.parse(e.in); const b = e.out ? Date.parse(e.out) : now;
  return Math.max(0, b - a);
}
export function fmtDuration(ms) {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return h ? `${h}h ${String(m).padStart(2, '0')}m` : m ? `${m}m ${String(sec).padStart(2, '0')}s` : `${sec}s`;
}
export function fmtClock(ms) {
  const s = Math.floor(ms / 1000);
  return [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60].map((n) => String(n).padStart(2, '0')).join(':');
}
export function fmtAgo(iso, now = Date.now()) {
  if (!iso) return 'never';
  const s = Math.max(0, Math.floor((now - Date.parse(iso)) / 1000));
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

// ---- pay periods (all on America/New_York calendar dates 'YYYY-MM-DD') ----
const D = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const K = (d) => d.toISOString().slice(0, 10);
const addDays = (k, n) => { const d = D(k); d.setUTCDate(d.getUTCDate() + n); return K(d); };
export { addDays };
const EPOCH_MONDAY = '2024-01-01'; // biweekly periods are anchored here so they stay stable
export function periodFor(type, anchorKey, custom) {
  if (type === 'custom') return { from: custom?.from || anchorKey, to: custom?.to || anchorKey };
  if (type === 'monthly') {
    const d = D(anchorKey);
    const from = K(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)));
    const to = K(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)));
    return { from, to };
  }
  if (type === 'biweekly') {
    const days = Math.round((D(anchorKey) - D(EPOCH_MONDAY)) / 86400000);
    const start = addDays(EPOCH_MONDAY, Math.floor(days / 14) * 14);
    return { from: start, to: addDays(start, 13) };
  }
  const dow = (D(anchorKey).getUTCDay() + 6) % 7; // Monday=0
  const from = addDays(anchorKey, -dow);
  return { from, to: addDays(from, 6) };
}
export function shiftPeriod(type, anchorKey, dir) {
  if (type === 'monthly') { const d = D(anchorKey); return K(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + dir, 1))); }
  return addDays(anchorKey, dir * (type === 'biweekly' ? 14 : 7));
}
export function inRange(entry, from, to) {
  const k = etDateKey(entry.in);
  return (!from || k >= from) && (!to || k <= to);
}

// Chat timestamps (ET): "12:31 AM" today, "Dec 4, 9:05 PM" otherwise.
const tf = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' });
const mdf = new Intl.DateTimeFormat('en-US', { timeZone: TZ, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
export function fmtChatTime(iso, now = Date.now()) {
  if (!iso) return '';
  return etDateKey(iso) === etDateKey(now) ? tf.format(new Date(iso)) : mdf.format(new Date(iso));
}
