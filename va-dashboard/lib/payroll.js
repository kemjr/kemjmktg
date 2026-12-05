// Pure payroll math. Integer maths (hundredths of an hour, cents) so results are deterministic.
import { durationMs, inRange } from './time.js';

export const hoursHundredths = (ms) => Math.round(ms / 36000);       // ms -> 1/100 hour
export const fmtHours = (h100) => (h100 / 100).toFixed(2);
export const rateToCents = (rate) => (rate === null || rate === undefined || rate === '' || isNaN(Number(rate)) ? null : Math.round(Number(rate) * 100));
export const owedCents = (h100, rateCents) => (rateCents === null ? null : Math.round((h100 * rateCents) / 100));
export const fmtMoney = (c) => (c === null || c === undefined ? '—' : '$' + (c / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

// Total tracked hours (completed entries only) -> hundredths
export function totalHours100(entries, from, to) {
  let ms = 0;
  for (const e of entries) if (e.out && inRange(e, from, to)) ms += durationMs(e);
  return hoursHundredths(ms);
}

/**
 * users: [{id, vaId, name, payRate, status}], entries: [{userId,in,out}]
 * Only completed entries whose clock-in date (ET) is in [from,to] count. Open shifts are listed separately.
 */
export function computePayroll(users, entries, from, to, now = Date.now()) {
  const rows = [];
  const open = [];
  for (const u of users) {
    let ms = 0, n = 0;
    for (const e of entries) {
      if (e.userId !== u.id || !inRange(e, from, to)) continue;
      if (e.out) { ms += durationMs(e); n++; }
      else open.push({ userId: u.id, vaId: u.vaId, name: u.name, in: e.in, runningMs: durationMs(e, now) });
    }
    if (!n && u.status !== 'active') continue;
    const h100 = hoursHundredths(ms);
    const rateCents = rateToCents(u.payRate);
    rows.push({ userId: u.id, vaId: u.vaId, name: u.name, status: u.status, rateCents, entries: n, hours100: h100, owedCents: owedCents(h100, rateCents) });
  }
  rows.sort((a, b) => (a.vaId || '').localeCompare(b.vaId || ''));
  const total = {
    hours100: rows.reduce((s, r) => s + r.hours100, 0),
    owedCents: rows.reduce((s, r) => s + (r.owedCents || 0), 0),
    unrated: rows.filter((r) => r.rateCents === null && r.hours100 > 0).length,
  };
  return { from, to, rows, open, total };
}
