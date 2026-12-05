import test from 'node:test';
import assert from 'node:assert/strict';
import { computePayroll, hoursHundredths, owedCents, rateToCents, fmtMoney, fmtHours, totalHours100 } from '../lib/payroll.js';
import { periodFor, shiftPeriod, etLocalToISO, isoToEtLocal, etDateKey, fmtDateTime } from '../lib/time.js';
import { toCsv } from '../lib/csv.js';
import { mdToHtml } from '../lib/md.js';

const H = 3600000;
const e = (userId, inn, ms) => ({ userId, in: inn, out: ms === null ? null : new Date(Date.parse(inn) + ms).toISOString() });
const users = [
  { id: 'a', vaId: 'VA-001', name: 'Ann', payRate: 15.5, status: 'active' },
  { id: 'b', vaId: 'VA-002', name: 'Bo', payRate: null, status: 'active' },
  { id: 'c', vaId: 'VA-003', name: 'Cy', payRate: 10, status: 'inactive' },
];

test('hours and money math is deterministic', () => {
  assert.equal(hoursHundredths(90 * 60000), 150);
  assert.equal(hoursHundredths(H * 3.75), 375);
  assert.equal(rateToCents(15.5), 1550);
  assert.equal(rateToCents(null), null);
  assert.equal(owedCents(375, 1550), 5813); // 3.75h * $15.50 = 58.125 -> 58.13
  assert.equal(owedCents(100, null), null);
  assert.equal(fmtMoney(5813), '$58.13');
  assert.equal(fmtMoney(123456789), '$1,234,567.89');
  assert.equal(fmtHours(375), '3.75');
});

test('payroll rows: hours x rate, totals, only completed entries, open shifts separate', () => {
  const entries = [
    e('a', '2026-12-01T14:00:00Z', 2.5 * H), e('a', '2026-12-02T14:00:00Z', 1.25 * H),
    e('a', '2026-12-03T14:00:00Z', null),                 // open: not counted
    e('b', '2026-12-01T15:00:00Z', 4 * H),                // no rate
    e('c', '2026-12-04T15:00:00Z', 2 * H),                // inactive but has hours -> included
  ];
  const p = computePayroll(users, entries, '2026-12-01', '2026-12-07', Date.parse('2026-12-03T16:00:00Z'));
  const A = p.rows.find((r) => r.vaId === 'VA-001'), B = p.rows.find((r) => r.vaId === 'VA-002'), C = p.rows.find((r) => r.vaId === 'VA-003');
  assert.equal(A.hours100, 375); assert.equal(A.owedCents, 5813); assert.equal(A.entries, 2);
  assert.equal(B.hours100, 400); assert.equal(B.owedCents, null);
  assert.equal(C.hours100, 200); assert.equal(C.owedCents, 2000);
  assert.equal(p.total.hours100, 975);
  assert.equal(p.total.owedCents, 5813 + 2000);          // unrated VA contributes nothing to $ total
  assert.equal(p.total.unrated, 1);
  assert.equal(p.open.length, 1); assert.equal(p.open[0].vaId, 'VA-001'); assert.equal(p.open[0].runningMs, 2 * H);
});

test('inactive VA with no hours is omitted; range uses New York dates', () => {
  // 2026-12-01T03:30Z is Nov 30 22:30 ET -> belongs to Nov 30, not Dec 1
  const entries = [e('a', '2026-12-01T03:30:00Z', H), e('a', '2026-12-01T05:30:00Z', H)];
  const dec = computePayroll(users, entries, '2026-12-01', '2026-12-31');
  assert.equal(dec.rows.find((r) => r.userId === 'a').hours100, 100);
  assert.equal(dec.rows.find((r) => r.userId === 'c'), undefined);
  const nov = computePayroll(users, entries, '2026-11-30', '2026-11-30');
  assert.equal(nov.rows.find((r) => r.userId === 'a').hours100, 100);
  assert.equal(totalHours100(entries, '2026-11-01', '2026-12-31'), 200);
});

test('rounding: rows are rounded to 0.01h first, so shown hours x rate = shown owed', () => {
  const p = computePayroll([{ id: 'a', vaId: 'VA-001', name: 'A', payRate: 20, status: 'active' }], [e('a', '2026-12-01T14:00:00Z', 20 * 60000 + 20000)], '2026-12-01', '2026-12-01');
  assert.equal(p.rows[0].hours100, 34);            // 20m20s = 0.3389h -> 0.34
  assert.equal(p.rows[0].owedCents, 680);          // 0.34 * 20 = 6.80
});

test('pay periods', () => {
  assert.deepEqual(periodFor('weekly', '2026-12-04'), { from: '2026-11-30', to: '2026-12-06' });
  assert.deepEqual(periodFor('weekly', '2026-11-30'), { from: '2026-11-30', to: '2026-12-06' });
  assert.deepEqual(periodFor('weekly', '2026-12-06'), { from: '2026-11-30', to: '2026-12-06' });
  assert.deepEqual(periodFor('monthly', '2026-12-04'), { from: '2026-12-01', to: '2026-12-31' });
  assert.deepEqual(periodFor('monthly', '2028-02-10'), { from: '2028-02-01', to: '2028-02-29' });
  assert.deepEqual(periodFor('custom', '2026-12-04', { from: '2026-12-02', to: '2026-12-09' }), { from: '2026-12-02', to: '2026-12-09' });
  const b = periodFor('biweekly', '2026-12-04');
  assert.equal((Date.parse(b.to) - Date.parse(b.from)) / 86400000, 13);
  assert.equal(new Date(b.from + 'T00:00:00Z').getUTCDay(), 1);        // Monday
  assert.ok(b.from <= '2026-12-04' && '2026-12-04' <= b.to);
  const next = periodFor('biweekly', shiftPeriod('biweekly', '2026-12-04', 1));
  assert.equal((Date.parse(next.from) - Date.parse(b.to)) / 86400000, 1); // contiguous
  assert.equal(shiftPeriod('monthly', '2026-12-04', 1), '2027-01-01');
  assert.equal(shiftPeriod('weekly', '2026-12-04', -1), '2026-11-27');
});

test('New York time conversion incl. DST', () => {
  assert.equal(etLocalToISO('2026-12-04T21:58'), '2026-12-05T02:58:00.000Z');   // EST
  assert.equal(etLocalToISO('2026-07-01T09:00'), '2026-07-01T13:00:00.000Z');   // EDT
  assert.equal(etLocalToISO('2026-03-08T03:30'), '2026-03-08T07:30:00.000Z');   // just after spring forward
  assert.equal(isoToEtLocal('2026-12-05T02:58:00.000Z'), '2026-12-04T21:58');
  assert.equal(etDateKey('2026-12-05T02:58:00.000Z'), '2026-12-04');
  assert.match(fmtDateTime('2026-12-05T02:58:00.000Z'), /Dec 4, 2026.*9:58 PM EST/);
  assert.match(fmtDateTime('2026-07-01T13:00:00.000Z'), /9:00 AM EDT/);
});

test('csv escapes and blocks formula injection', () => {
  assert.equal(toCsv([['a,b', 'q"t', '=SUM(A1)', '5', '-3']]), '"a,b","q""t",\'=SUM(A1),5,-3');
});

test('markdown is HTML-escaped', () => {
  const h = mdToHtml('# Hi\n<script>alert(1)</script> **b** [x](javascript:alert(1)) [ok](https://a.co)\n- one');
  assert.ok(!h.includes('<script>')); assert.ok(h.includes('<h1>Hi</h1>')); assert.ok(h.includes('<strong>b</strong>'));
  assert.ok(!h.includes('href="javascript')); assert.ok(h.includes('href="https://a.co"')); assert.ok(h.includes('<li>one</li>'));
});

// ---------------- Telegram bridge ----------------
test('telegram: outgoing label is bold, HTML-escaped; link command parsing; display names', async () => {
  const { formatOutgoing, escHtml, parseLinkCommand, tgDisplayName } = await import('../lib/telegram.js');
  assert.equal(formatOutgoing({ name: 'Lyssa', vaId: 'VA-001' }, 'hi <b>team</b> & co'), '<b>Lyssa, VA-001:</b> hi &lt;b&gt;team&lt;/b&gt; &amp; co');
  assert.equal(formatOutgoing({ name: 'KemJ (Admin)', vaId: null }, 'x'), '<b>KemJ (Admin):</b> x');
  assert.equal(formatOutgoing({ name: '<script>', vaId: 'VA-002' }, 'y'), '<b>&lt;script&gt;, VA-002:</b> y');
  assert.equal(escHtml('a<b>&'), 'a&lt;b&gt;&amp;');
  assert.equal(parseLinkCommand('/link abc234'), 'ABC234');
  assert.equal(parseLinkCommand('  /link@kemjmbot  XYZ789 '), 'XYZ789');
  assert.equal(parseLinkCommand('/link'), '');
  assert.equal(parseLinkCommand('/linkABC'), null);
  assert.equal(parseLinkCommand('please /link ABC'), null);
  assert.equal(parseLinkCommand(undefined), null);
  assert.equal(tgDisplayName({ first_name: 'Grace', last_name: 'H' }), 'Grace H');
  assert.equal(tgDisplayName({ username: 'gracie' }), '@gracie');
  assert.equal(tgDisplayName({}), 'Telegram user');
});

test('telegram: webhook secret derives from SESSION_SECRET (stable, header-safe) unless set explicitly', async () => {
  const { webhookSecret, checkWebhookSecret } = await import('../lib/telegram.js');
  const old = { ...process.env };
  process.env.SESSION_SECRET = 'a'.repeat(32); delete process.env.TELEGRAM_WEBHOOK_SECRET;
  const s1 = webhookSecret();
  assert.match(s1, /^[A-Za-z0-9_-]{16,256}$/);
  assert.equal(webhookSecret(), s1);
  assert.ok(checkWebhookSecret(s1)); assert.ok(!checkWebhookSecret(s1 + 'x')); assert.ok(!checkWebhookSecret(null));
  process.env.SESSION_SECRET = 'b'.repeat(32); assert.notEqual(webhookSecret(), s1);
  process.env.TELEGRAM_WEBHOOK_SECRET = 'explicit_secret_value_123'; assert.equal(webhookSecret(), 'explicit_secret_value_123');
  process.env = old;
});

test('telegram: tg() never leaks the token in errors; uses TELEGRAM_API_BASE', async () => {
  const { tg } = await import('../lib/telegram.js');
  const old = { ...process.env }; const realFetch = globalThis.fetch;
  const TOKEN = '123456:' + 'A'.repeat(35);
  process.env.TELEGRAM_BOT_TOKEN = TOKEN; process.env.TELEGRAM_API_BASE = 'http://tg.mock';
  let seen;
  globalThis.fetch = async (u, o) => { seen = { u, body: JSON.parse(o.body) }; return { status: 400, json: async () => ({ ok: false, error_code: 400, description: `Bad Request: chat not found for ${TOKEN}` }) }; };
  await assert.rejects(tg('sendMessage', { chat_id: -1, text: 'x' }), (e) => !e.message.includes(TOKEN) && e.message.includes('[token]') && e.code === 400);
  assert.equal(seen.u, `http://tg.mock/bot${TOKEN}/sendMessage`); assert.equal(seen.body.chat_id, -1);
  globalThis.fetch = async () => { throw new Error('connect ECONNREFUSED ' + TOKEN); };
  await assert.rejects(tg('getMe'), (e) => !e.message.includes(TOKEN));
  globalThis.fetch = async () => ({ status: 200, json: async () => ({ ok: true, result: { username: 'kemj_test_bot' } }) });
  assert.equal((await tg('getMe')).username, 'kemj_test_bot');
  delete process.env.TELEGRAM_BOT_TOKEN;
  await assert.rejects(tg('getMe'), /not set/);
  globalThis.fetch = realFetch; process.env = old;
});

test('team chat store: capped list, version bumps, one-time expiring link codes, one Telegram per user', async () => {
  process.env.DEV_STORE_FILE = `/tmp/va-unit-${process.pid}.json`;
  const chat = await import('../lib/chat.js');
  const { getStore } = await import('../lib/store.js');
  const { hit } = await import('../lib/telegram.js');
  const v0 = await chat.chatVersion();
  for (let i = 0; i < 5; i++) await chat.addMessage({ source: 'dashboard', name: 'A', text: 'm' + i, userId: 'u1' });
  assert.equal(await chat.chatVersion(), v0 + 5);
  const last = await chat.recentMessages(3);
  assert.deepEqual(last.map((m) => m.text), ['m2', 'm3', 'm4']);
  const p = chat.presentMessage({ ...last[0], tgUserId: '999' }, { id: 'u1' });
  assert.equal(p.mine, true); assert.ok(!('tgUserId' in p)); assert.ok(!('userId' in p));
  const s = getStore();
  for (let i = 0; i < 8; i++) await s.rpush('cap:test', i);
  await s.ltrim('cap:test', -3, -1);
  assert.deepEqual(await s.lrange('cap:test', 0, -1), [5, 6, 7]);
  const { code } = await chat.createLinkCode({ id: 'u1' });
  assert.match(code, /^[A-HJ-NP-Z2-9]{6}$/);
  assert.equal(await chat.consumeLinkCode(code), 'u1');
  assert.equal(await chat.consumeLinkCode(code), null, 'one-time');
  await s.set('tg:code:OLD123', { userId: 'u1', exp: Date.now() - 1 });
  assert.equal(await chat.consumeLinkCode('OLD123'), null, 'expired');
  await chat.saveLink('u1', { id: 111 }, 'Old Phone');
  await chat.saveLink('u1', { id: 222, username: 'new' }, 'New Phone');
  assert.equal(await s.hget('tg:links', '111'), null);
  assert.equal((await s.hget('tg:links', '222')).userId, 'u1');
  assert.equal(await s.hget('tg:linkof', 'u1'), '222');
  assert.ok(await chat.removeLink('222')); assert.equal(await s.hget('tg:linkof', 'u1'), null);
  assert.deepEqual(chat.senderLabel({ role: 'admin', id: 'admin', name: 'KemJ' }), { name: 'KemJ (Admin)', vaId: null, role: 'admin' });
  const key = 'rl:test:' + Math.random();
  assert.deepEqual([await hit(key, 2), await hit(key, 2), await hit(key, 2)], [true, true, false]);
});
