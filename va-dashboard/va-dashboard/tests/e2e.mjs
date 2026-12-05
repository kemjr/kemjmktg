// End-to-end test: starts `next start` against the DEV-ONLY local store with random throwaway credentials
// generated in-process (never printed), drives Chrome via playwright-core, saves screenshots.
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';
import http from 'node:http';
import { chromium } from 'playwright-core';

const PORT = 3100, BASE = `http://localhost:${PORT}`;
const SHOTS = process.env.SHOTS_DIR || '/workspace/va-dashboard-shots';
const rnd = () => crypto.randomBytes(9).toString('hex');
const ADMIN_USER = 'kemj', ADMIN_PW = rnd(), SECRET = rnd() + rnd();
const VA1 = { name: 'Alice Tester', username: 'alice', pw: rnd() }, VA2 = { name: 'Bob Tester', username: 'bob', pw: rnd() };
const storeFile = path.join('/tmp', `va-e2e-${Date.now()}.json`);
// ---- mock Telegram Bot API (the real token is never used by tests) ----
const TG_PORT = 3199, TG_TOKEN = '987654:' + crypto.randomBytes(18).toString('base64url');
const TG_SECRET = crypto.createHmac('sha256', SECRET).update('telegram-webhook-v1').digest('base64url');
const tgCalls = []; const tgState = { url: '' };
const tgServer = http.createServer((req, res) => {
  let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => {
    const m = /^\/bot([^/]+)\/(\w+)$/.exec(req.url) || [];
    const send = (o, code = 200) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (m[1] !== TG_TOKEN) return send({ ok: false, error_code: 401, description: 'Unauthorized' }, 401);
    const params = b ? JSON.parse(b) : {}; tgCalls.push({ method: m[2], params });
    if (m[2] === 'getMe') return send({ ok: true, result: { id: 987654, is_bot: true, first_name: 'KemJ Test Bot', username: 'kemj_test_bot', can_read_all_group_messages: false, can_join_groups: true } });
    if (m[2] === 'getWebhookInfo') return send({ ok: true, result: { url: tgState.url, pending_update_count: 0 } });
    if (m[2] === 'setWebhook') { tgState.url = params.url; tgState.secret = params.secret_token; tgState.allowed = params.allowed_updates; return send({ ok: true, result: true }); }
    if (m[2] === 'getChat') return send({ ok: true, result: { id: params.chat_id, type: 'supergroup', title: 'Chem JM Group 2' } });
    if (m[2] === 'sendMessage' && String(params.text).includes('FAILME')) return send({ ok: false, error_code: 400, description: 'Bad Request: message is too fun' }, 400);
    if (m[2] === 'sendMessage' || m[2] === 'deleteMessage') return send({ ok: true, result: { message_id: tgCalls.length } });
    send({ ok: false, error_code: 404, description: 'Not Found' }, 404);
  });
}).listen(TG_PORT);
fs.mkdirSync(SHOTS, { recursive: true });

const results = []; let failed = 0;
async function t(name, fn) {
  try { await fn(); results.push(`PASS  ${name}`); console.log('PASS ', name); }
  catch (e) { failed++; results.push(`FAIL  ${name}\n      ${e.message.split('\n')[0]}`); console.log('FAIL ', name, '\n     ', e.message.split('\n')[0]); }
}
const ok = (c, m) => { if (!c) throw new Error(m || 'assertion failed'); };
const eq = (a, b, m) => { if (a !== b) throw new Error(`${m || 'expected equal'}: got ${JSON.stringify(a)} want ${JSON.stringify(b)}`); };

function png(w = 64, h = 36, rgb = [200, 60, 90]) {
  const crc = (buf) => { let c, crcv = ~0; for (const b of buf) { c = (crcv ^ b) & 0xff; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcv = (crcv >>> 8) ^ c; } return ~crcv >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = y * (w * 3 + 1) + 1 + x * 3; raw[o] = rgb[0] * (x / w) | 0 + 40; raw[o + 1] = rgb[1]; raw[o + 2] = rgb[2] + (y * 3); }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', String(PORT)], {
  env: { ...process.env, ADMIN_USERNAME: ADMIN_USER, ADMIN_PASSWORD: ADMIN_PW, SESSION_SECRET: SECRET, DEV_STORE_FILE: storeFile, TELEGRAM_BOT_TOKEN: TG_TOKEN, TELEGRAM_API_BASE: `http://localhost:${TG_PORT}`, TELEGRAM_CHAT_ID: '', TELEGRAM_WEBHOOK_SECRET: '', REDIS_URL: '', KV_URL: '', KV_REST_API_URL: '', KV_REST_API_TOKEN: '', UPSTASH_REDIS_REST_URL: '', UPSTASH_REDIS_REST_TOKEN: '' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let serverLog = ''; server.stdout.on('data', (d) => (serverLog += d)); server.stderr.on('data', (d) => (serverLog += d));
for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/login')).ok) break; } catch {} await new Promise((r) => setTimeout(r, 500)); }

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const newCtx = () => browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'], baseURL: BASE });
const consoleErrors = [];
async function newPage(ctx) { const p = await ctx.newPage(); p.on('pageerror', (e) => consoleErrors.push(e.message)); return p; }
async function login(page, u, pw) {
  await page.goto('/login'); await page.fill('#u', u); await page.fill('#p', pw); await page.click('button.btn.primary');
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
}
const shot = async (page, name) => { await page.waitForFunction(() => !document.querySelector('.toast'), null, { timeout: 6000 }).catch(() => {}); await page.waitForTimeout(150); await page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: true }); };
const api = async (ctx, method, url, body) => { const r = await ctx.request.fetch(BASE + url, { method, data: body, headers: body ? { 'Content-Type': 'application/json' } : {} }); let j = null; try { j = await r.json(); } catch {} return { status: r.status(), json: j }; };
const parseHours = (s) => parseFloat(s.replace(/[$,]/g, ''));

const PAGES = ['/', '/time-bank', '/spark-codes', '/winners', '/display-cards', '/landing-pages', '/spark-spy', '/business-center', '/clip-library', '/clip-library/background-videos', '/telegram', '/team-chat', '/ops/time-tracking', '/ops/va-master-list', '/ops/payroll', '/ops/monitor'];
const APIS = [
  ['GET', '/api/auth/me'],
  ['GET', '/api/admin/users'], ['POST', '/api/admin/users', { name: 'x', username: 'xxxxone', password: 'longenough' }],
  ['PATCH', '/api/admin/users/nobody', { name: 'y' }],
  ['GET', '/api/admin/payroll?from=2026-11-01&to=2026-11-30'], ['GET', '/api/admin/monitor'],
  ['POST', '/api/admin/time/entries', { userId: 'x', in: '2026-11-01T00:00:00Z', out: '2026-11-01T01:00:00Z' }],
  ['PATCH', '/api/admin/time/entries/x', { out: '2026-11-01T02:00:00Z' }], ['DELETE', '/api/admin/time/entries/x'],
  ['GET', '/api/c/spark'], ['POST', '/api/c/spark', { code: 'x' }], ['PATCH', '/api/c/spark/x', { code: 'y' }], ['DELETE', '/api/c/spark/x'],
  ['GET', '/api/c/winners'], ['POST', '/api/c/winners', { title: 'x' }],
  ['GET', '/api/c/display-cards'], ['POST', '/api/c/display-cards', { name: 'x' }], ['PATCH', '/api/c/display-cards/x', { status: 'inactive' }], ['DELETE', '/api/c/display-cards/x'],
  ['GET', '/api/c/landing-pages'], ['POST', '/api/c/landing-pages', { name: 'x' }],
  ['GET', '/api/pages/spark-spy'], ['PUT', '/api/pages/spark-spy', { content: 'x' }],
  ['GET', '/api/pages/telegram'], ['PUT', '/api/pages/telegram', { link: 'https://t.me/x' }],
  ['GET', '/api/time/status'], ['GET', '/api/time/entries'], ['POST', '/api/time/clock', { action: 'in' }],
  ['GET', '/api/chat'], ['POST', '/api/chat', { text: 'x' }], ['POST', '/api/chat/link', {}],
  ['GET', '/api/telegram/setup'], ['POST', '/api/telegram/setup', { action: 'test' }],
];
const VA_BLOCKED_PAGES = PAGES.filter((p) => !['/time-bank', '/spark-codes', '/winners', '/team-chat'].includes(p) && p !== '/');
const FORBIDDEN_RE = /payRate|rateCents|owedCents|hours100|passwordHash|"password"|lastSeenAt|addedById|storeKind|"users"|payroll|ADMIN_PASSWORD|SESSION_SECRET|tempPassword/;
function assertClean(obj, label) {
  const s = JSON.stringify(obj);
  const m = s.match(FORBIDDEN_RE);
  ok(!m, `${label} leaked ${m && m[0]}: ${s.slice(0, 400)}`);
}


const adminCtx = await newCtx(), vaCtx = await newCtx();
const admin = await newPage(adminCtx), va = await newPage(vaCtx);
let va1Id, va2Id;

try {
  // ---------------- AUTH ----------------
  await t('login page renders; wrong password rejected', async () => {
    await admin.goto('/login'); await shot(admin, '01-login');
    await admin.fill('#u', ADMIN_USER); await admin.fill('#p', 'wrong-password'); await admin.click('button.btn.primary');
    await admin.waitForSelector('.alert.error'); ok((await admin.textContent('.alert.error')).includes('Invalid'));
  });
  await t('login wall: / and every page route redirect to /login when logged out', async () => {
    const c = await newCtx();
    const root = await c.request.get(BASE + '/', { maxRedirects: 0 });
    ok([301, 302, 303, 307, 308].includes(root.status()), 'root status ' + root.status());
    ok((root.headers()['location'] || '').endsWith('/login'), 'root Location: ' + root.headers()['location']);
    for (const path of PAGES) {
      const r = await c.request.get(BASE + path, { maxRedirects: 0 });
      ok([301, 302, 303, 307, 308].includes(r.status()), `${path} status ${r.status()}`);
      ok((r.headers()['location'] || '').endsWith('/login'), `${path} -> ${r.headers()['location']}`);
    }
    const p = await newPage(c);
    await p.goto('/'); ok(p.url().includes('/login'), 'browser /');
    ok(await p.locator('#u').isVisible(), 'login form, no app content');
    eq(await p.locator('[data-testid=ops-section]').count(), 0);
    await p.goto('/time-bank'); ok(p.url().includes('/login'), 'browser /time-bank');
    await p.goto('/spark-codes'); ok(p.url().includes('/login'), 'browser /spark-codes');
    await c.close();
  });
  await t('login wall: every API route returns 401 when logged out (login/logout stay public)', async () => {
    const c = await newCtx();
    for (const [m, u, b] of APIS) {
      const r = await api(c, m, u, b);
      eq(r.status, 401, `${m} ${u} -> ${r.status}`);
      if (r.json) { eq(r.json.error, 'Not signed in', `${m} ${u} body`); ok(!JSON.stringify(r.json).match(FORBIDDEN_RE), `${m} ${u} body clean`); }
    }
    eq((await api(c, 'POST', '/api/auth/logout', {})).status, 200, 'logout is public');
    const loginRes = await api(c, 'POST', '/api/auth/login', { username: 'nope', password: 'nope' });
    eq(loginRes.status, 401, 'bad login still 401'); ok((loginRes.json?.error || '').includes('Invalid'), 'login error from handler, not the wall');
    await c.close();
  });
  await t('admin login works; session cookie is httpOnly; no password in cookie', async () => {
    await login(admin, ADMIN_USER, ADMIN_PW);
    const ck = (await adminCtx.cookies()).find((c) => c.name === 'va_session');
    ok(ck && ck.httpOnly && ck.sameSite === 'Lax', 'cookie flags');
    ok(!Buffer.from(ck.value.split('.')[0], 'base64url').toString().includes(ADMIN_PW), 'pw not in cookie');
    ok(await admin.isVisible('[data-testid=ops-section]'), 'ops visible to admin');
  });
  await t('tampered or forged session cookie is rejected', async () => {
    const c = await newCtx();
    const forged = Buffer.from(JSON.stringify({ role: 'admin', sub: 'admin', exp: 9999999999 })).toString('base64url') + '.AAAA';
    await c.addCookies([{ name: 'va_session', value: forged, url: BASE }]);
    eq((await api(c, 'GET', '/api/admin/users')).status, 401); await c.close();
  });

  // ---------------- ADMIN CREATES VAs ----------------
  await t('admin creates a VA (auto password + auto VA ID) via UI', async () => {
    await admin.goto('/ops/va-master-list');
    await admin.click('[data-testid=add-va]');
    await admin.fill('[data-testid=va-name]', VA1.name); await admin.fill('[data-testid=va-username]', VA1.username);
    await admin.fill('[data-testid=va-rate]', '20'); await admin.click('[data-testid=va-save]');
    await admin.waitForSelector('[data-testid=temp-password]');
    VA1.pw = (await admin.textContent('[data-testid=temp-password]')).trim(); ok(VA1.pw.length >= 8, 'temp password shown');
    await admin.click('text=Done');
    const row = admin.locator('[data-testid=va-row]', { hasText: VA1.username });
    eq((await row.locator('[data-testid=va-id]').textContent()).trim(), 'VA-001');
  });
  await t('admin creates a second VA with chosen password; duplicate username rejected', async () => {
    const r = await api(adminCtx, 'POST', '/api/admin/users', { name: VA2.name, username: VA2.username, password: VA2.pw, payRate: 15.5, jobRole: 'Spark VA', timezone: 'Asia/Manila', startDate: '2026-11-01' });
    eq(r.status, 201); eq(r.json.user.vaId, 'VA-002'); ok(!JSON.stringify(r.json).includes('passwordHash'), 'no hash leaked'); va2Id = r.json.user.id;
    eq((await api(adminCtx, 'POST', '/api/admin/users', { name: 'X', username: VA2.username, password: 'longenough1' })).status, 400);
    eq((await api(adminCtx, 'POST', '/api/admin/users', { name: 'X', username: ADMIN_USER, password: 'longenough1' })).status, 400, 'admin username reserved');
    eq((await api(adminCtx, 'POST', '/api/admin/users', { name: 'X', username: 'shortpw', password: 'abc' })).status, 400, 'short pw');
    va1Id = (await api(adminCtx, 'GET', '/api/admin/users')).json.users.find((u) => u.username === 'alice').id;
  });
  await t('passwords are stored hashed (scrypt), never plaintext', async () => {
    const raw = fs.readFileSync(storeFile, 'utf8');
    ok(raw.includes('scrypt$'), 'scrypt hash present'); ok(!raw.includes(VA1.pw) && !raw.includes(VA2.pw) && !raw.includes(ADMIN_PW), 'no plaintext passwords in store');
  });

  // ---------------- VA LOGIN + CLOCK ----------------
  await t('VA logs in; sidebar has exactly Time Bank, Spark Codes, Winners Board and Team Chat', async () => {
    await login(va, VA1.username, VA1.pw);
    await va.goto('/time-bank'); await va.waitForSelector('[data-testid=clock-btn]');
    const labels = await va.evaluate(() => [...document.querySelectorAll('.sidebar .nav-item')].map((n) => { const c = n.cloneNode(true); c.querySelectorAll('.ico,.chev').forEach((x) => x.remove()); return c.textContent.trim(); }));
    eq(labels.join(' | '), 'Time Bank - VAs | Spark Codes | Winners Board | Team Chat');
    eq(await va.locator('[data-testid=ops-section]').count(), 0);
    const html = await va.content();
    for (const word of ['Operations', 'Payroll', 'Display Cards', 'Landing Pages', 'Spark Spy', 'Business Center', 'Clip Library', 'Telegram', 'Monitor VAs', 'VA Master List']) {
      ok(!html.includes(word), 'VA sidebar leaked: ' + word);
    }
  });
  await t('admin Clip Library expands to show Background Videos child', async () => {
    await admin.goto('/time-bank');
    eq(await admin.locator('[data-nav="/clip-library/background-videos"]').count(), 0);
    await admin.click('[data-testid=clip-toggle]'); await admin.waitForSelector('[data-nav="/clip-library/background-videos"]');
    await admin.click('[data-nav="/clip-library/background-videos"]'); await admin.waitForURL('**/clip-library/background-videos');
    ok(await admin.locator('h1', { hasText: 'Background Videos' }).isVisible());
  });
  await t('VA clocks in with one button, status/timer shown; double clock-in prevented', async () => {
    await va.goto('/time-bank'); await va.waitForSelector('[data-testid=clock-btn]');
    eq((await va.textContent('[data-testid=clock-status]')).trim(), 'You are clocked out');
    await va.click('[data-testid=clock-btn]'); await va.waitForFunction(() => document.querySelector('[data-testid=clock-status]')?.textContent.includes('clocked in'));
    ok(await va.isVisible('[data-testid=clock-timer]'));
    const again = await api(vaCtx, 'POST', '/api/time/clock', { action: 'in' }); eq(again.status, 409);
    const race = await Promise.all([1, 2, 3, 4].map(() => api(vaCtx, 'POST', '/api/time/clock', { action: 'in' }))); ok(race.every((r) => r.status === 409), 'all duplicates refused');
    await shot(va, '05-time-bank-va-clocked-in');
  });
  await t('concurrent clock-ins by a fresh VA create exactly one open entry', async () => {
    const c = await newCtx(); await login(await newPage(c), VA2.username, VA2.pw);
    const rs = await Promise.all([1, 2, 3, 4, 5].map(() => api(c, 'POST', '/api/time/clock', { action: 'in' })));
    eq(rs.filter((r) => r.status === 200).length, 1, 'exactly one success');
    eq((await api(c, 'POST', '/api/time/clock', { action: 'out' })).status, 200);
    eq((await api(c, 'POST', '/api/time/clock', { action: 'out' })).status, 409, 'cannot clock out twice'); await c.close();
  });
  await t('admin sees who is clocked in right now and since when (Time Bank + Monitor)', async () => {
    await admin.goto('/time-bank'); await admin.waitForSelector('[data-testid=live-row]');
    const txt = await admin.textContent('[data-testid=live-row]'); ok(txt.includes('Alice Tester') && txt.includes('VA-001') && /\d{1,2}:\d{2}\s?[AP]M\s?E[SD]T/.test(txt), 'row: ' + txt);
    await admin.goto('/ops/monitor'); await admin.waitForSelector('[data-testid=monitor-in-row]');
    const m = await admin.textContent('[data-testid=monitor-in]'); ok(m.includes('Alice Tester') && /\d\d:\d\d:\d\d/.test(m), 'running timer');
    ok((await admin.textContent('[data-testid=monitor-out]')).includes('Bob Tester'), 'Bob listed as clocked out with last seen');
    ok((await admin.textContent('[data-testid=stat-clocked-in]')).includes('1'));
  });
  await t('VA clocks out; own history shows in/out/duration in ET', async () => {
    await new Promise((r) => setTimeout(r, 1200));
    await va.goto('/time-bank'); await va.waitForSelector('[data-testid=clock-btn]'); await va.click('[data-testid=clock-btn]');
    await va.waitForFunction(() => document.querySelector('[data-testid=clock-status]')?.textContent.includes('clocked out'));
    await va.waitForSelector('[data-testid=entry-row]');
    const row = await va.textContent('[data-testid=entry-row]'); ok(/E[SD]T/.test(row) && !row.includes('Clocked in'), 'closed entry: ' + row);
    ok((await va.content()).includes('Clock in (ET)'), 'zone label');
  });

  // ---------------- TIME ADMIN: edit, filters, CSV, totals ----------------
  const D = (s) => new Date(s).toISOString();
  await t('seed historical entries (admin add) incl. an open shift', async () => {
    const mk = (userId, a, b) => api(adminCtx, 'POST', '/api/admin/time/entries', { userId, in: D(a), out: b ? D(b) : null });
    eq((await mk(va1Id, '2026-11-10T14:00:00Z', '2026-11-10T16:30:00Z')).status, 201);   // 2.5h
    eq((await mk(va1Id, '2026-11-11T14:00:00Z', '2026-11-11T15:15:00Z')).status, 201);   // 1.25h
    eq((await mk(va2Id, '2026-11-10T13:00:00Z', '2026-11-10T17:00:00Z')).status, 201);   // 4h
    eq((await mk(va2Id, '2026-11-12T13:00:00Z', null)).status, 201);                      // open shift (not counted)
    eq((await mk(va2Id, '2026-11-13T13:00:00Z', '2026-11-13T12:00:00Z')).status, 400, 'out before in rejected');
    eq((await mk(va2Id, '2026-11-14T13:00:00Z', null)).status, 409, 'second open shift for same VA rejected');
  });
  await t('Time Tracking - Master: all VAs, filters by VA and date range, total hours stat follows filter', async () => {
    await admin.goto('/ops/time-tracking'); await admin.waitForSelector('[data-testid=entry-row]');
    ok((await admin.locator('[data-testid=entry-row]').count()) >= 5, 'rows');
    await admin.fill('[data-testid=filter-from]', '2026-11-09'); await admin.fill('[data-testid=filter-to]', '2026-11-15');
    await admin.waitForFunction(() => document.querySelectorAll('[data-testid=entry-row]').length === 4);
    eq(parseHours(await admin.locator('[data-testid=stat-total-hours] .v').textContent()), 7.75, 'total hours in range');
    ok((await admin.textContent('[data-testid=stat-open]')).includes('1'), 'open shift stat');
    await admin.selectOption('[data-testid=filter-va]', va1Id);
    await admin.waitForFunction(() => document.querySelectorAll('[data-testid=entry-row]').length === 2);
    eq(parseHours(await admin.locator('[data-testid=stat-total-hours] .v').textContent()), 3.75, 'VA1 total');
    await shot(admin, '04-ops-time-tracking-master');
  });
  await t('admin edits an entry (ET input) and the duration updates', async () => {
    await admin.locator('[data-testid=entry-row]', { hasText: '2.50' }).locator('[data-testid=edit-entry]').click();
    await admin.fill('[data-testid=edit-out]', '2026-11-10T12:00'); // 12:00 ET = 17:00Z; in is 09:00 ET -> 3h
    await admin.click('[data-testid=save-entry]');
    await admin.waitForFunction(() => document.querySelector('[data-testid=stat-total-hours] .v')?.textContent.trim() === '4.25');
  });
  await t('CSV export of history log has timestamps in ET and durations', async () => {
    const [dl] = await Promise.all([admin.waitForEvent('download'), admin.click('[data-testid=export-csv]')]);
    const csv = fs.readFileSync(await dl.path(), 'utf8');
    ok(csv.startsWith('VA ID,VA,Clock in (America/New_York)'), 'header'); ok(csv.includes('Alice Tester') && /EST/.test(csv) && csv.includes('3.00'), csv.slice(0, 300)); ok(!csv.includes('Bob Tester'), 'filtered to VA1');
  });
  await t('VA sees only their own history (even when asking for another userId)', async () => {
    const r = await api(vaCtx, 'GET', `/api/time/entries?userId=${va2Id}`);
    eq(r.status, 200); ok(r.json.entries.every((e) => e.userId === va1Id), 'only own'); ok(r.json.entries.length >= 3);
    assertClean(r.json, 'time/entries');
    ok(r.json.entries.every((e) => !('name' in e) && !('vaId' in e) && !('payRate' in e)), 'no names/rates on VA entries');
  });

  // ---------------- PAYROLL ----------------
  await t('Payroll: hours x rate per VA, grand total, periods weekly/biweekly/monthly/custom', async () => {
    await admin.goto('/ops/payroll'); await admin.waitForSelector('[data-testid=payroll-table]');
    await admin.click('[data-testid=period-custom]');
    await admin.fill('[data-testid=custom-from]', '2026-11-09'); await admin.fill('[data-testid=custom-to]', '2026-11-15');
    await admin.waitForFunction(() => document.querySelector('[data-testid=p-total-hours]')?.textContent.trim() === '8.25');
    const row = (id) => admin.locator(`[data-testid=payroll-row][data-vaid=${id}]`);
    eq((await row('VA-001').locator('[data-testid=p-rate]').textContent()).trim(), '$20.00');
    eq((await row('VA-001').locator('[data-testid=p-hours]').textContent()).trim(), '4.25');   // 3.00 (edited) + 1.25
    eq((await row('VA-001').locator('[data-testid=p-owed]').textContent()).trim(), '$85.00');
    eq((await row('VA-002').locator('[data-testid=p-hours]').textContent()).trim(), '4.00');
    eq((await row('VA-002').locator('[data-testid=p-owed]').textContent()).trim(), '$62.00'); // 4 x 15.50
  });
  await t('Payroll totals, open shift listed separately (not counted), period buttons', async () => {
    eq((await admin.textContent('[data-testid=p-total-hours]')).trim(), '8.25');
    eq((await admin.textContent('[data-testid=p-total-owed]')).trim(), '$147.00');
    eq(parseHours(await admin.locator('[data-testid=stat-total-owed] .v').textContent()), 147);
    ok((await admin.textContent('[data-testid=open-table]')).includes('Bob Tester'), 'open shift listed');
    await admin.click('[data-testid=period-weekly]'); await admin.fill('[data-testid=period-anchor]', '2026-11-12');
    await admin.waitForFunction(() => document.querySelector('[data-testid=period-label]')?.textContent.includes('Mon, Nov 9, 2026'));
    ok((await admin.textContent('[data-testid=period-label]')).includes('Sun, Nov 15, 2026'));
    eq((await admin.textContent('[data-testid=p-total-hours]')).trim(), '8.25');
    await admin.click('[data-testid=period-prev]'); await admin.waitForFunction(() => document.querySelector('[data-testid=p-total-hours]')?.textContent.trim() === '0.00');
    await admin.click('[data-testid=period-monthly]'); await admin.fill('[data-testid=period-anchor]', '2026-11-20');
    await admin.waitForFunction(() => document.querySelector('[data-testid=period-label]')?.textContent.includes('Nov 1, 2026') && document.querySelector('[data-testid=p-total-hours]')?.textContent.trim() === '8.25');
    await admin.click('[data-testid=period-biweekly]'); await admin.fill('[data-testid=period-anchor]', '2026-11-12');
    await admin.waitForFunction(() => document.querySelector('[data-testid=p-total-hours]')?.textContent.trim() === '8.25');
    await admin.click('[data-testid=period-custom]'); await admin.fill('[data-testid=custom-from]', '2026-11-09'); await admin.fill('[data-testid=custom-to]', '2026-11-15');
    await admin.waitForFunction(() => document.querySelector('[data-testid=p-total-hours]')?.textContent.trim() === '8.25');
    await shot(admin, '07-ops-payroll');
  });
  await t('Payroll CSV export (rows + TOTAL line)', async () => {
    const [dl] = await Promise.all([admin.waitForEvent('download'), admin.click('[data-testid=payroll-csv]')]);
    const csv = fs.readFileSync(await dl.path(), 'utf8').split('\r\n');
    eq(csv[0], 'VA ID,Name,Hourly rate ($),Tracked hours,Amount owed ($),Period start,Period end');
    ok(csv.includes('VA-001,Alice Tester,20.00,4.25,85.00,2026-11-09,2026-11-15'), csv.join(' / '));
    ok(csv.includes('VA-002,Bob Tester,15.50,4.00,62.00,2026-11-09,2026-11-15'));
    ok(csv.includes('TOTAL,,,8.25,147.00,2026-11-09,2026-11-15'));
  });
  await t('Payroll API: invalid range rejected', async () => { eq((await api(adminCtx, 'GET', '/api/admin/payroll?from=2026-11-15&to=2026-11-09')).status, 400); });

  // ---------------- VA MASTER LIST ----------------
  await t('VA Master List: visible VA ID; inline edit of name and hourly rate persists', async () => {
    await admin.goto('/ops/va-master-list'); await admin.waitForSelector('[data-testid=va-row]');
    const row = admin.locator('[data-testid=va-row][data-vaid=VA-002]');
    await row.locator('[data-testid=inline-rate]').fill('18.25'); await row.locator('[data-testid=inline-rate]').press('Enter');
    await row.locator('[data-testid=inline-name]').fill('Bob Renamed'); await row.locator('[data-testid=inline-name]').press('Enter');
    await admin.waitForTimeout(600); await admin.reload(); await admin.waitForSelector('[data-testid=va-row]');
    const r2 = admin.locator('[data-testid=va-row][data-vaid=VA-002]');
    eq(await r2.locator('[data-testid=inline-rate]').inputValue(), '18.25'); eq(await r2.locator('[data-testid=inline-name]').inputValue(), 'Bob Renamed');
    await r2.locator('[data-testid=inline-name]').fill(VA2.name); await r2.locator('[data-testid=inline-name]').press('Enter');
    await r2.locator('[data-testid=inline-rate]').fill('15.5'); await r2.locator('[data-testid=inline-rate]').press('Enter'); await admin.waitForTimeout(500);
  });
  await t('VA Master List: edit via form changes rate, role, notes', async () => {
    await admin.locator('[data-testid=va-row][data-vaid=VA-001]').locator('[data-testid=va-edit]').click();
    await admin.fill('[data-testid=va-rate]', '21'); await admin.click('[data-testid=va-save]'); await admin.waitForTimeout(500);
    eq(await admin.locator('[data-testid=va-row][data-vaid=VA-001] [data-testid=inline-rate]').inputValue(), '21');
    await api(adminCtx, 'PATCH', `/api/admin/users/${va1Id}`, { payRate: 20 });
    eq((await api(adminCtx, 'PATCH', `/api/admin/users/${va1Id}`, { payRate: -5 })).status, 400, 'negative rate rejected');
    await admin.reload(); await admin.waitForSelector('[data-testid=va-row]'); await shot(admin, '06-ops-va-master-list');
  });

  // ---------------- SPARK CODES ----------------
  await t('Spark Codes: add (UI), search, tag filter, edit, copy button, delete', async () => {
    await admin.goto('/spark-codes'); await admin.waitForSelector('[data-testid=spark-add]');
    const add = async (page, code, name, offer, geo, tags, notes) => {
      await page.click('[data-testid=spark-add]'); await page.fill('[data-testid=f-code]', code); await page.fill('[data-testid=f-name]', name);
      await page.fill('[data-testid=f-offer]', offer); await page.fill('[data-testid=f-geo]', geo); await page.fill('[data-testid=f-tags]', tags);
      await page.locator('textarea').fill(notes); await page.click('[data-testid=f-save]'); await page.waitForSelector('.overlay', { state: 'detached' });
    };
    await add(admin, '#HUQ4K7ZX9A', 'Cash app hook v1', 'CashApp CPI', 'US', 'cash, hook-1', 'Top performer');
    await add(admin, '#BLK2M8TT3P', 'Gaming unboxing', 'Gaming CPI', 'CA', 'gaming, hook-2', 'Testing');
    await add(admin, '#ZZZ1', 'Third', 'Other', 'UK', 'misc', '');
    eq(await admin.locator('[data-testid=spark-row]').count(), 3);
    await admin.fill('[data-testid=spark-search]', 'gaming'); eq(await admin.locator('[data-testid=spark-row]').count(), 1);
    await admin.fill('[data-testid=spark-search]', 'HUQ4K'); eq(await admin.locator('[data-testid=spark-row]').count(), 1);
    await admin.fill('[data-testid=spark-search]', 'hook-2'); eq(await admin.locator('[data-testid=spark-row]').count(), 1, 'search by tag');
    await admin.fill('[data-testid=spark-search]', 'nomatchxyz'); eq(await admin.locator('[data-testid=spark-row]').count(), 0);
    await admin.fill('[data-testid=spark-search]', '');
    await admin.selectOption('select[aria-label="Filter by tag"]', 'cash'); eq(await admin.locator('[data-testid=spark-row]').count(), 1); await admin.selectOption('select[aria-label="Filter by tag"]', '');
    // copy
    await admin.locator('[data-testid=spark-row]', { hasText: 'HUQ4K7ZX9A' }).locator('[data-testid=spark-copy]').click();
    eq(await admin.evaluate(() => navigator.clipboard.readText()), '#HUQ4K7ZX9A', 'clipboard');
    // edit
    await admin.locator('[data-testid=spark-row]', { hasText: 'ZZZ1' }).locator('[data-testid=spark-edit]').click();
    await admin.fill('[data-testid=f-name]', 'Third (edited)'); await admin.click('[data-testid=f-save]');
    await admin.waitForSelector('text=Third (edited)');
    // delete
    admin.once('dialog', (d) => d.accept());
    await admin.locator('[data-testid=spark-row]', { hasText: 'ZZZ1' }).locator('[data-testid=spark-delete]').click();
    await admin.waitForFunction(() => document.querySelectorAll('[data-testid=spark-row]').length === 2);
    await shot(admin, '02-spark-codes');
  });
  await t('Spark Codes: VA can add, sees "added by", cannot edit/delete admin entries', async () => {
    await va.goto('/spark-codes'); await va.waitForSelector('[data-testid=spark-row]');
    eq(await va.locator('[data-testid=spark-edit]').count(), 0, 'no edit buttons on others entries');
    await va.click('[data-testid=spark-add]'); await va.fill('[data-testid=f-code]', '#VA-OWN-1'); await va.fill('[data-testid=f-tags]', 'va-added'); await va.click('[data-testid=f-save]');
    await va.waitForSelector('text=#VA-OWN-1');
    const row = va.locator('[data-testid=spark-row]', { hasText: 'VA-OWN-1' }); ok((await row.textContent()).includes('Alice Tester'), 'added by');
    eq(await row.locator('[data-testid=spark-edit]').count(), 1, 'own entry editable');
    const listRes = await api(vaCtx, 'GET', '/api/c/spark'); assertClean(listRes.json, 'spark list');
    ok(listRes.json.items.every((i) => typeof i.addedBy === 'string' && !('addedById' in i) && typeof i.mine === 'boolean'), 'addedBy is a display name only');
    const adminItem = listRes.json.items.find((i) => i.code === '#HUQ4K7ZX9A');
    eq(adminItem.addedBy, 'KemJ'); eq(adminItem.mine, false);
    const own = listRes.json.items.find((i) => i.code === '#VA-OWN-1'); eq(own.mine, true); eq(own.addedBy, 'Alice Tester');
    eq((await api(vaCtx, 'PATCH', `/api/c/spark/${adminItem.id}`, { code: 'hacked' })).status, 403); eq((await api(vaCtx, 'DELETE', `/api/c/spark/${adminItem.id}`)).status, 403);
  });

  // ---------------- WINNERS ----------------
  await t('Winners: admin adds card linked to a Spark code; VA adds one; added-by shown; VA cannot edit admin card', async () => {
    await admin.goto('/winners'); await admin.waitForSelector('[data-testid=winner-add]');
    await admin.click('[data-testid=winner-add]'); await admin.fill('[data-testid=w-title]', 'Cash hook v1 — 4.2x ROAS'); await admin.fill('[data-testid=w-offer]', 'CashApp CPI'); await admin.fill('[data-testid=w-geo]', 'US');
    const opt = await admin.locator('[data-testid=w-sparkid] option', { hasText: 'HUQ4K7ZX9A' }).getAttribute('value'); await admin.selectOption('[data-testid=w-sparkid]', opt);
    await admin.fill('[data-testid=w-metrics]', 'CPI $1.80, CTR 2.1%, 412 installs/day'); await admin.fill('[data-testid=w-why]', 'Strong first-second hook, native feel');
    await admin.locator('input[placeholder="https://"]').first().fill('https://example.com/ad'); await admin.click('[data-testid=w-save]'); await admin.waitForSelector('[data-testid=winner-card]');
    const card = admin.locator('[data-testid=winner-card]').first();
    const txt = await card.textContent(); ok(txt.includes('#HUQ4K7ZX9A') && txt.includes('Added by KemJ') && txt.includes('CPI $1.80') && txt.includes('Strong first-second'), txt);
    await va.goto('/winners'); await va.waitForSelector('[data-testid=winner-card]');
    eq(await va.locator('[data-testid=winner-edit]').count(), 0);
    await va.click('[data-testid=winner-add]'); await va.fill('[data-testid=w-title]', 'Gaming unboxing winner'); await va.fill('[data-testid=w-sparkcode]', '#BLK2M8TT3P'); await va.click('[data-testid=w-save]');
    await va.waitForFunction(() => document.querySelectorAll('[data-testid=winner-card]').length === 2);
    ok((await va.locator('[data-testid=winner-card]', { hasText: 'Gaming unboxing' }).textContent()).includes('Added by Alice Tester'));
    const wr = await api(vaCtx, 'GET', '/api/c/winners'); assertClean(wr.json, 'winners list');
    ok(wr.json.items.every((i) => typeof i.addedBy === 'string' && !('addedById' in i)), 'winner addedBy is a display name only');
    const w = wr.json.items.find((i) => i.addedBy === 'KemJ'); eq(w.mine, false);
    eq((await api(vaCtx, 'PATCH', `/api/c/winners/${w.id}`, { title: 'x' })).status, 403);
    await admin.goto('/winners'); await admin.waitForFunction(() => document.querySelectorAll('[data-testid=winner-card]').length === 2); await shot(admin, '03-winners');
  });

  // ---------------- DISPLAY CARDS / LANDING PAGES ----------------
  const PNG = path.join('/tmp', 'va-e2e.png'); fs.writeFileSync(PNG, png(320, 180));
  await t('Display Cards: admin adds (URL + upload), status dots, view-only for VA', async () => {
    await admin.goto('/display-cards'); await admin.waitForSelector('[data-testid=card-add]');
    await admin.click('[data-testid=card-add]'); await admin.fill('[data-testid=c-name]', 'Cash Stack Card'); await admin.setInputFiles('[data-testid=c-upload]', PNG);
    await admin.waitForSelector('img[alt=preview]'); ok((await admin.getAttribute('img[alt=preview]', 'src')).startsWith('data:image/jpeg'), 'uploaded as data URL');
    await admin.fill('[data-testid=c-link]', 'https://example.com/card1'); await admin.fill('[data-testid=c-notes]', 'Main card for US'); await admin.click('[data-testid=c-save]');
    await admin.waitForSelector('[data-testid=board-card]');
    await admin.click('[data-testid=card-add]'); await admin.fill('[data-testid=c-name]', 'Old Retired Card'); await admin.fill('[data-testid=c-image]', 'https://example.com/x.png'); await admin.selectOption('[data-testid=c-status]', 'inactive'); await admin.click('[data-testid=c-save]');
    await admin.click('[data-testid=card-add]'); await admin.fill('[data-testid=c-name]', 'Gift Wheel Card'); await admin.click('[data-testid=c-save]');
    await admin.waitForFunction(() => document.querySelectorAll('[data-testid=board-card]').length === 3);
    const dot = admin.locator('[data-testid=board-card]', { hasText: 'Cash Stack' }).locator('.dot');
    ok((await dot.getAttribute('class')).includes('active'));
    eq(await admin.locator('[data-testid=board-card]', { hasText: 'Old Retired' }).locator('.dot').evaluate((e) => getComputedStyle(e).backgroundColor), 'rgb(235, 87, 87)', 'inactive = red');
    eq(await dot.evaluate((e) => getComputedStyle(e).backgroundColor), 'rgb(63, 185, 80)', 'active = green');
    // bad image + bad link rejected
    eq((await api(adminCtx, 'POST', '/api/c/display-cards', { name: 'x', image: 'javascript:alert(1)' })).status, 400);
    eq((await api(adminCtx, 'POST', '/api/c/display-cards', { name: 'x', link: 'javascript:alert(1)' })).status, 400);
    eq((await api(adminCtx, 'POST', '/api/c/display-cards', { name: 'x', status: 'weird' })).status, 400);
  });
  await t('status filter (All/Active/Inactive) and search', async () => {
    const n = () => admin.locator('[data-testid=board-card]').count();
    eq(await n(), 3); await admin.click('[data-testid=filter-active]'); eq(await n(), 2);
    await admin.click('[data-testid=filter-inactive]'); eq(await n(), 1); eq(await admin.locator('[data-testid=card-name]').textContent(), 'Old Retired Card');
    await admin.click('[data-testid=filter-all]'); await admin.fill('[data-testid=cards-search]', 'gift'); eq(await n(), 1);
    await admin.fill('[data-testid=cards-search]', 'main card'); eq(await n(), 1, 'search in notes'); await admin.fill('[data-testid=cards-search]', '');
    ok((await admin.textContent('[data-testid=filter-active]')).includes('2') && (await admin.textContent('[data-testid=filter-inactive]')).includes('1'), 'counts');
  });
  await t('one-click optimistic status toggle: flips before the server replies, persists', async () => {
    await admin.route('**/api/c/display-cards/*', async (route) => { if (route.request().method() === 'PATCH') await new Promise((r) => setTimeout(r, 1500)); await route.continue(); });
    const card = admin.locator('[data-testid=board-card]', { hasText: 'Gift Wheel' });
    eq(await card.getAttribute('data-status'), 'active');
    const resp = admin.waitForResponse((r) => r.request().method() === 'PATCH' && r.url().includes('/api/c/display-cards/'));
    await card.locator('[data-testid=status-toggle]').click();
    await admin.waitForFunction(() => [...document.querySelectorAll('[data-testid=board-card]')].find((c) => c.textContent.includes('Gift Wheel'))?.dataset.status === 'inactive', null, { timeout: 700 }); // flipped well before the 1.5s response
    await resp; await admin.unroute('**/api/c/display-cards/*');
    await admin.reload(); await admin.waitForSelector('[data-testid=board-card]');
    eq(await admin.locator('[data-testid=board-card]', { hasText: 'Gift Wheel' }).getAttribute('data-status'), 'inactive', 'persisted');
    await admin.locator('[data-testid=board-card]', { hasText: 'Gift Wheel' }).locator('[data-testid=status-toggle]').click(); // back to active
    await admin.waitForFunction(() => [...document.querySelectorAll('[data-testid=board-card]')].find((c) => c.textContent.includes('Gift Wheel'))?.dataset.status === 'active');
  });
  await t('optimistic toggle rolls back and shows an error if the server fails', async () => {
    await admin.route('**/api/c/display-cards/*', (route) => (route.request().method() === 'PATCH' ? route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"boom"}' }) : route.continue()));
    const card = admin.locator('[data-testid=board-card]', { hasText: 'Cash Stack' });
    await card.locator('[data-testid=status-toggle]').click();
    await admin.waitForSelector('.toast.err'); eq(await card.getAttribute('data-status'), 'active', 'rolled back');
    await admin.unroute('**/api/c/display-cards/*');
  });
  await t('Display Cards: VA cannot open the page (404) or call the API (403)', async () => {
    eq((await vaCtx.request.get(BASE + '/display-cards')).status(), 404);
    const get = await api(vaCtx, 'GET', '/api/c/display-cards'); eq(get.status, 403); assertClean(get.json, 'display-cards 403');
    eq((await api(vaCtx, 'POST', '/api/c/display-cards', { name: 'x' })).status, 403);
    const id = (await api(adminCtx, 'GET', '/api/c/display-cards')).json.items[0].id;
    eq((await api(vaCtx, 'PATCH', `/api/c/display-cards/${id}`, { status: 'inactive' })).status, 403);
    eq((await api(vaCtx, 'DELETE', `/api/c/display-cards/${id}`)).status, 403);
    await admin.goto('/display-cards'); await admin.waitForSelector('[data-testid=board-card]'); await shot(admin, '08-display-cards');
  });
  await t('Landing Pages: same board (add, toggle, filter, delete), VA view-only', async () => {
    await admin.goto('/landing-pages'); await admin.waitForSelector('[data-testid=card-add]');
    await admin.click('[data-testid=card-add]'); await admin.fill('[data-testid=c-name]', 'Spark Quiz Lander v3'); await admin.fill('[data-testid=c-link]', 'https://lander.example.com/v3'); await admin.fill('[data-testid=c-image]', 'https://example.com/lp.png'); await admin.fill('[data-testid=c-notes]', 'Blue theme, 4-step quiz'); await admin.click('[data-testid=c-save]');
    await admin.click('[data-testid=card-add]'); await admin.fill('[data-testid=c-name]', 'Old Lander v1'); await admin.selectOption('[data-testid=c-status]', 'inactive'); await admin.click('[data-testid=c-save]');
    await admin.waitForFunction(() => document.querySelectorAll('[data-testid=board-card]').length === 2);
    await admin.locator('[data-testid=board-card]', { hasText: 'Old Lander' }).locator('[data-testid=status-toggle]').click();
    await admin.waitForFunction(() => document.querySelectorAll('[data-testid=board-card][data-status=active]').length === 2);
    await admin.click('[data-testid=filter-inactive]'); eq(await admin.locator('[data-testid=board-card]').count(), 0); ok((await admin.textContent('.empty')).includes('Nothing matches'));
    await admin.click('[data-testid=filter-all]');
    admin.once('dialog', (d) => d.accept()); await admin.locator('[data-testid=board-card]', { hasText: 'Old Lander' }).locator('[data-testid=card-delete]').click();
    await admin.waitForFunction(() => document.querySelectorAll('[data-testid=board-card]').length === 1);
    await admin.locator('[data-testid=board-card]').locator('[data-testid=status-toggle]').click(); // make a red one for the screenshot
    await admin.waitForTimeout(300);
    eq((await vaCtx.request.get(BASE + '/landing-pages')).status(), 404);
    eq((await api(vaCtx, 'GET', '/api/c/landing-pages')).status, 403);
    await shot(admin, '09-landing-pages');
  });

  // ---------------- PLACEHOLDER PAGES ----------------
  await t('placeholder page: admin edits markdown (script is neutralised); VA cannot view it', async () => {
    await admin.goto('/spark-spy'); await admin.waitForSelector('[data-testid=page-edit]'); await admin.click('[data-testid=page-edit]');
    await admin.fill('[data-testid=page-textarea]', '# Welcome\n- Step **one**\n- Step two <script>window.__xss=1</script>\n[Doc](https://example.com)'); await admin.click('[data-testid=page-save]');
    await admin.waitForSelector('[data-testid=page-content] h1');
    ok((await admin.textContent('[data-testid=page-content] h1')) === 'Welcome'); eq(await admin.locator('[data-testid=page-content] li').count(), 2);
    eq(await admin.evaluate(() => window.__xss), undefined);
    eq((await vaCtx.request.get(BASE + '/spark-spy')).status(), 404);
    eq((await api(vaCtx, 'GET', '/api/pages/spark-spy')).status, 403);
    eq((await api(vaCtx, 'PUT', '/api/pages/spark-spy', { content: 'pwned' })).status, 403);
  });
  await t('Team Telegram Chat: admin sets link; VA cannot see it; non-http link rejected', async () => {
    await admin.goto('/telegram'); await admin.click('[data-testid=page-edit]'); await admin.fill('[data-testid=telegram-input]', 'https://t.me/example_team'); await admin.click('[data-testid=page-save]');
    await admin.waitForSelector('[data-testid=telegram-link]');
    eq(await admin.getAttribute('[data-testid=telegram-link]', 'href'), 'https://t.me/example_team');
    eq((await vaCtx.request.get(BASE + '/telegram')).status(), 404);
    eq((await api(vaCtx, 'GET', '/api/pages/telegram')).status, 403);
    eq((await api(adminCtx, 'PUT', '/api/pages/telegram', { link: 'javascript:alert(1)' })).status, 400);
  });
  await t('VA Day Off page is removed (404 for a logged-in admin)', async () => {
    eq((await admin.goto('/day-off')).status(), 404, 'day off page removed');
  });
  await t('Start Here onboarding page is removed (404 for a logged-in admin)', async () => {
    eq((await admin.goto('/start-here')).status(), 404, 'start here page removed');
  });

  // ---------------- VA BLOCKED FROM ADMIN ----------------
  await t('VA is blocked from every admin-only page (404) — server-side, no content leaked', async () => {
    for (const path of VA_BLOCKED_PAGES) {
      const r = await vaCtx.request.get(BASE + path); eq(r.status(), 404, path);
      const body = await r.text();
      ok(!/Payroll Dashboard|hourly rate|Amount owed|ADMIN_PASSWORD|payRate|VA Master List/i.test(body), 'no admin content leaked in ' + path);
    }
    const blocked = await va.goto('/ops/payroll');
    ok(blocked && blocked.status() === 404, 'browser status ' + (blocked && blocked.status()));
    ok(/not found/i.test(await va.content()), 'not-found body');
    ok(!(await va.content()).includes('Payroll Dashboard'), 'no payroll UI');
  });
  await t('VA is blocked from every admin API (403); allowed JSON bodies are audited', async () => {
    const calls = [
      ['GET', '/api/admin/users'], ['POST', '/api/admin/users', { name: 'h', username: 'hacker1', password: 'longenough1' }],
      ['PATCH', `/api/admin/users/${va1Id}`, { payRate: 999 }], ['PATCH', `/api/admin/users/${va2Id}`, { resetPassword: true }],
      ['GET', '/api/admin/payroll?from=2026-11-01&to=2026-11-30'], ['GET', '/api/admin/monitor'],
      ['POST', '/api/admin/time/entries', { userId: va1Id, in: D('2026-11-20T10:00:00Z'), out: D('2026-11-20T20:00:00Z') }],
      ['GET', '/api/c/display-cards'], ['GET', '/api/c/landing-pages'],
      ['GET', '/api/pages/spark-spy'], ['GET', '/api/pages/business-center'],
      ['GET', '/api/pages/clip-library'], ['GET', '/api/pages/background-videos'], ['GET', '/api/pages/telegram'],
      ['GET', '/api/telegram/setup'], ['POST', '/api/telegram/setup', { action: 'test' }],
      ['POST', '/api/telegram/setup', { action: 'select', chatId: '-100123' }], ['POST', '/api/telegram/setup', { action: 'webhook' }],
    ];
    const e = (await api(vaCtx, 'GET', '/api/time/entries')).json.entries[0];
    calls.push(['PATCH', `/api/admin/time/entries/${e.id}`, { out: D('2030-01-01T00:00:00Z') }], ['DELETE', `/api/admin/time/entries/${e.id}`]);
    for (const [m, u, b] of calls) {
      const r = await api(vaCtx, m, u, b);
      eq(r.status, 403, `${m} ${u}`);
      assertClean(r.json, `${m} ${u}`);
    }
    const me = await api(vaCtx, 'GET', '/api/auth/me');
    eq(me.status, 200);
    assertClean(me.json, '/api/auth/me');
    eq(Object.keys(me.json.user).sort().join(','), 'id,name,role,username,vaId');
    eq(me.json.user.role, 'va'); ok(!('storeKind' in me.json));
    const st = await api(vaCtx, 'GET', '/api/time/status'); eq(st.status, 200); assertClean(st.json, 'time/status');
    const en = await api(vaCtx, 'GET', '/api/time/entries'); eq(en.status, 200); assertClean(en.json, 'time/entries');
    ok(en.json.entries.every((x) => x.userId === va1Id), 'only own entries');
    eq((await api(adminCtx, 'POST', '/api/time/clock', { action: 'in' })).status, 403, 'admin does not clock');
  });
  await t('cross-origin mutation is refused (CSRF origin check)', async () => {
    const r = await vaCtx.request.fetch(BASE + '/api/time/clock', { method: 'POST', data: { action: 'in' }, headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' } });
    eq(r.status(), 403);
  });

  // ---------------- BRANDING ----------------
  await t('KemJ Marketing branding: tab title, favicon, login logo, sidebar monogram (assets public, images load)', async () => {
    const c = await newCtx(); const p = await newPage(c);
    await p.goto('/login'); eq(await p.title(), 'KemJ Marketing — VA Workspace');
    eq((await p.textContent('.login h1')).trim(), 'Login');
    for (const u of ['/icon.png', '/brand/kemj-logo-light.png', '/brand/kemj-monogram-light.png']) eq((await c.request.get(BASE + u, { maxRedirects: 0 })).status(), 200, u);
    ok(await p.evaluate(() => [...document.querySelectorAll('link[rel~=icon]')].some((l) => l.href.includes('/icon.png'))), 'icon link');
    await p.waitForFunction(() => document.querySelector('[data-testid=login-logo]').naturalWidth > 0);
    await shot(p, 'brand-login'); await c.close();
    await va.goto('/time-bank'); await va.waitForFunction(() => document.querySelector('.ws-mark')?.naturalWidth > 0);
    ok((await va.textContent('[data-testid=brand]')).includes('KemJ Marketing'));
    await va.screenshot({ path: path.join(SHOTS, 'brand-sidebar-va.png'), clip: { x: 0, y: 0, width: 280, height: 240 } });
  });

  // ---------------- TEAM CHAT + TELEGRAM BRIDGE ----------------
  const GROUP = -1001234567890;
  let upd = 1000;
  const hook = async (message, secret = TG_SECRET) => {
    const r = await fetch(BASE + '/api/telegram/webhook', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(secret ? { 'X-Telegram-Bot-Api-Secret-Token': secret } : {}) }, body: JSON.stringify({ update_id: ++upd, message: { message_id: upd, date: Math.floor(Date.now() / 1000), ...message } }) });
    return r.status;
  };
  const grp = { id: GROUP, type: 'supergroup', title: 'Chem JM Group 2' };
  const lyssaTg = { id: 7001, is_bot: false, first_name: 'Lyssa', last_name: 'T', username: 'lyssa_t' };
  const aliceTg = { id: 7002, is_bot: false, first_name: 'Ali', username: 'ali_tg' };
  const sends = () => tgCalls.filter((c) => c.method === 'sendMessage');
  await t('Team Chat works dashboard-only (banner) before a group is chosen', async () => {
    await va.goto('/team-chat'); await va.waitForSelector('[data-testid=tg-off-banner]');
    const before = sends().length;
    await va.fill('[data-testid=chat-input]', 'Hello from the dashboard'); await va.keyboard.press('Enter');
    await va.waitForSelector('[data-testid=chat-msg]:has-text("Hello from the dashboard")');
    const m = va.locator('[data-testid=chat-msg]').last();
    ok((await m.textContent()).includes('Alice Tester') && (await m.textContent()).includes('VA-001') && (await m.textContent()).includes('Dashboard'), 'label');
    eq(sends().length, before, 'nothing sent to Telegram');
    const r = await api(vaCtx, 'GET', '/api/chat'); eq(r.status, 200); assertClean(r.json, '/api/chat'); ok(!JSON.stringify(r.json).includes('tgUserId'), 'no tg ids');
    eq(r.json.telegram.connected, false);
  });
  await t('webhook: wrong/missing secret rejected; group detected but not mirrored until chosen', async () => {
    eq(await hook({ chat: grp, from: lyssaTg, text: 'x' }, 'wrong'), 401);
    eq(await hook({ chat: grp, from: lyssaTg, text: 'x' }, null), 401);
    eq(await hook({ chat: grp, from: lyssaTg, text: 'before selection' }), 200);
    const r = await api(vaCtx, 'GET', '/api/chat'); ok(!JSON.stringify(r.json).includes('before selection'), 'not mirrored yet');
  });
  await t('Telegram setup API (admin): webhook connect uses secret + message updates, pick detected group', async () => {
    eq((await admin.goto('/ops/telegram-setup')).status(), 404, 'setup page removed');
    const st = await api(adminCtx, 'GET', '/api/telegram/setup'); eq(st.json.bot.username, 'kemj_test_bot');
    const r = await adminCtx.request.fetch(BASE + '/api/telegram/setup', { method: 'POST', data: { action: 'webhook' }, headers: { 'Content-Type': 'application/json', 'X-Forwarded-Host': 'va-dashboard-blond.vercel.app' } });
    eq(r.status(), 200);
    eq(tgState.url, 'https://va-dashboard-blond.vercel.app/api/telegram/webhook'); eq(tgState.secret, TG_SECRET); eq(JSON.stringify(tgState.allowed), '["message"]');
    const st2 = await api(adminCtx, 'GET', '/api/telegram/setup'); ok(JSON.stringify(st2.json.chats).includes('Chem JM Group 2'), 'detected');
    const gid = st2.json.chats.find((c) => c.title === 'Chem JM Group 2').id;
    eq((await api(adminCtx, 'POST', '/api/telegram/setup', { action: 'select', chatId: gid })).status, 200);
    eq((await api(adminCtx, 'GET', '/api/telegram/setup')).json.chat.title, 'Chem JM Group 2');
    eq((await api(adminCtx, 'POST', '/api/telegram/setup', { action: 'select', chatId: '-999' })).status, 400, 'undetected group refused');
  });
  await t('dashboard -> Telegram: VA and admin messages posted with bold escaped labels', async () => {
    await va.reload(); await va.waitForSelector('[data-testid=tg-link-panel]');
    eq(await va.locator('[data-testid=tg-off-banner]').count(), 0, 'banner gone');
    await va.fill('[data-testid=chat-input]', 'Shift <starts> now & go'); await va.click('[data-testid=chat-send]');
    await va.waitForSelector('[data-testid=chat-msg]:has-text("Shift <starts> now")');
    const last = sends().at(-1).params;
    eq(String(last.chat_id), String(GROUP)); eq(last.parse_mode, 'HTML');
    eq(last.text, '<b>Alice Tester, VA-001:</b> Shift &lt;starts&gt; now &amp; go');
    eq((await api(adminCtx, 'POST', '/api/chat', { text: 'Welcome team' })).status, 201);
    eq(sends().at(-1).params.text, '<b>KemJ (Admin):</b> Welcome team');
    const f = await api(vaCtx, 'POST', '/api/chat', { text: 'FAILME please' });
    eq(f.status, 201); eq(f.json.message.tg, 'failed'); ok(f.json.tgError.includes('too fun'), 'error surfaced');
    ok(!f.json.tgError.includes(TG_TOKEN), 'token not leaked');
    eq((await api(vaCtx, 'POST', '/api/chat', { text: '   ' })).status, 400);
    eq((await api(vaCtx, 'POST', '/api/chat', { text: 'x'.repeat(2001) })).status, 400);
  });
  await t('Telegram -> dashboard: group text appears (Telegram badge, TG name); bots/other chats/DMs ignored', async () => {
    eq(await hook({ chat: grp, from: lyssaTg, text: 'Hi from Telegram' }), 200);
    await va.waitForSelector('[data-testid=chat-msg][data-source=telegram]:has-text("Hi from Telegram")', { timeout: 9000 });
    const t1 = await va.locator('[data-testid=chat-msg][data-source=telegram]').last().textContent();
    ok(t1.includes('Lyssa T') && t1.includes('Telegram'), t1);
    await hook({ chat: grp, from: { id: 987654, is_bot: true, first_name: 'Bot' }, text: 'BOT ECHO' });
    await hook({ chat: { id: -100555, type: 'group', title: 'Other' }, from: lyssaTg, text: 'OTHER CHAT' });
    await hook({ chat: { id: 7001, type: 'private', first_name: 'Lyssa' }, from: lyssaTg, text: 'PRIVATE DM' });
    await hook({ chat: { ...grp, is_forum: true }, from: lyssaTg, text: 'ACTIVES TOPIC', message_thread_id: 42, is_topic_message: true });
    await hook({ chat: { ...grp, is_forum: true }, from: lyssaTg, text: 'General topic msg' });
    const fgrp = { ...grp, is_forum: true };
    await hook({ chat: fgrp, from: lyssaTg, text: 'WINNERS TOPIC', message_thread_id: 43, is_topic_message: true, reply_to_message: { message_id: 43, chat: fgrp, forum_topic_created: { name: 'winners' } } });
    await hook({ chat: fgrp, from: lyssaTg, text: 'Actives topic msg', message_thread_id: 42, is_topic_message: true, reply_to_message: { message_id: 42, chat: fgrp, forum_topic_created: { name: 'actives' } } });
    await hook({ chat: fgrp, from: lyssaTg, text: 'Actives again', message_thread_id: 42, is_topic_message: true });
    await hook({ chat: fgrp, from: lyssaTg, text: 'UNKNOWN TOPIC', message_thread_id: 99, is_topic_message: true });
    await hook({ chat: fgrp, from: lyssaTg, text: 'General topic msg' });
    await hook({ chat: grp, from: lyssaTg, photo: [{ file_id: 'x' }], caption: 'look' });
    const r = JSON.stringify((await api(vaCtx, 'GET', '/api/chat')).json);
    ok(!r.includes('BOT ECHO') && !r.includes('OTHER CHAT') && !r.includes('PRIVATE DM') && !r.includes('ACTIVES TOPIC'), 'ignored');
    ok(r.includes('General topic msg'), 'General topic mirrored');
    ok(r.includes('📷 Photo: look'), 'media placeholder');
    // duplicate delivery of the same update is stored once
    const body = JSON.stringify({ update_id: 55555, message: { message_id: 1, date: 1, chat: grp, from: lyssaTg, text: 'DUP-ONCE' } });
    for (let i = 0; i < 2; i++) await fetch(BASE + '/api/telegram/webhook', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': TG_SECRET }, body });
    eq(((await api(vaCtx, 'GET', '/api/chat')).json.messages.filter((m) => m.text === 'DUP-ONCE')).length, 1);
  });
  await t('linking: VA gets one-time code, /link in group links and is hidden; linked messages show VA name + ID', async () => {
    await va.click('[data-testid=tg-link-btn]'); await va.waitForSelector('[data-testid=tg-link-code]');
    const code = /\/link ([A-Z0-9]{6})/.exec(await va.textContent('[data-testid=tg-link-code]'))[1];
    const n = tgCalls.length;
    eq(await hook({ chat: grp, from: aliceTg, text: `/link@kemj_test_bot ${code}` }), 200);
    const reply = tgCalls.slice(n).find((c) => c.method === 'sendMessage');
    ok(reply && reply.params.text.includes('Linked') && reply.params.text.includes('Alice Tester, VA-001'), 'confirmation reply');
    ok(tgCalls.slice(n).some((c) => c.method === 'deleteMessage'), 'tries to hide the /link message');
    const m = tgCalls.length;
    await hook({ chat: grp, from: lyssaTg, text: `/link ${code}` });
    ok(tgCalls.slice(m).find((c) => c.method === 'sendMessage').params.text.includes('invalid or expired'), 'code is one-time');
    await hook({ chat: grp, from: aliceTg, text: 'Linked hello' });
    await va.waitForSelector('[data-testid=chat-msg]:has-text("Linked hello")', { timeout: 9000 });
    const t2 = await va.locator('[data-testid=chat-msg]:has-text("Linked hello")').textContent();
    ok(t2.includes('Alice Tester') && t2.includes('VA-001') && t2.includes('Telegram'), t2);
    ok(!JSON.stringify((await api(vaCtx, 'GET', '/api/chat')).json).includes('/link'), '/link not shown in chat');
    await va.reload(); await va.waitForSelector('[data-testid=tg-linked]');
    ok((await va.textContent('[data-testid=tg-linked]')).includes('@ali_tg'));
  });
  await t('admin can unlink via API', async () => {
    const st = await api(adminCtx, 'GET', '/api/telegram/setup'); const l = st.json.links.find((x) => JSON.stringify(x).includes('Alice Tester')); ok(l, 'link listed');
    eq((await api(adminCtx, 'POST', '/api/telegram/setup', { action: 'unlink', tgId: String(l.tgId) })).status, 200);
    await hook({ chat: grp, from: aliceTg, text: 'After unlink' });
    const msgs = (await api(vaCtx, 'GET', '/api/chat')).json.messages; const am = msgs.find((x) => x.text === 'After unlink');
    eq(am.name, 'Ali'); eq(am.vaId, null);
  });
  await t('per-user send rate limit (10/min) returns a friendly 429', async () => {
    const c = await newCtx(); eq((await api(c, 'POST', '/api/auth/login', { username: VA2.username, password: VA2.pw })).status, 200);
    let codes = [];
    for (let i = 0; i < 11; i++) codes.push((await api(c, 'POST', '/api/chat', { text: 'spam ' + i })).status);
    eq(codes.slice(0, 10).every((x) => x === 201), true, codes.join(','));
    const last = await api(c, 'POST', '/api/chat', { text: 'one more' }); eq(last.status, 429); ok(/too fast/.test(last.json.error));
    await c.close();
  });
  await t('Team Chat polls every few seconds and only when visible', async () => {
    let hits = 0; const h = (r) => r.url().includes('/api/chat') && hits++; va.on('request', h);
    await va.goto('/team-chat'); await va.waitForSelector('[data-testid=chat-list]'); const first = hits;
    await va.waitForTimeout(9000); va.off('request', h); ok(hits - first >= 2, `polled ${hits - first} times`);
  });
  await va.goto('/team-chat'); await va.waitForSelector('[data-testid=chat-msg]'); await va.waitForTimeout(400); await shot(va, 'telegram-team-chat-va');

  // ---------------- DEACTIVATE / RESET ----------------
  await t('deactivated VA is locked out immediately; reactivation restores access', async () => {
    await admin.goto('/ops/va-master-list'); await admin.waitForSelector('[data-testid=va-row]');
    await admin.locator('[data-testid=va-row][data-vaid=VA-001]').locator('[data-testid=va-toggle]').click();
    await admin.waitForSelector('[data-testid=va-row][data-vaid=VA-001] .pill.bad');
    eq((await api(vaCtx, 'GET', '/api/time/entries')).status, 401, 'existing session dead');
    const c = await newCtx(); const p = await newPage(c); await p.goto('/login'); await p.fill('#u', VA1.username); await p.fill('#p', VA1.pw); await p.click('button.btn.primary'); await p.waitForSelector('.alert.error'); await c.close();
    await admin.locator('[data-testid=va-row][data-vaid=VA-001]').locator('[data-testid=va-toggle]').click(); await admin.waitForSelector('[data-testid=va-row][data-vaid=VA-001] .pill.good');
    eq((await api(vaCtx, 'GET', '/api/time/entries')).status, 200, 'session works again');
  });
  await t('admin resets a VA password: old fails, new works', async () => {
    admin.once('dialog', (d) => d.accept());
    await admin.locator('[data-testid=va-row][data-vaid=VA-002]').locator('[data-testid=va-reset]').click();
    await admin.waitForSelector('[data-testid=temp-password]'); const np = (await admin.textContent('[data-testid=temp-password]')).trim(); await admin.click('text=Done');
    const c = await newCtx(); const p = await newPage(c); await p.goto('/login'); await p.fill('#u', VA2.username); await p.fill('#p', VA2.pw); await p.click('button.btn.primary'); await p.waitForSelector('.alert.error');
    await login(p, VA2.username, np); ok(!p.url().includes('/login')); await c.close();
  });
  await t('Monitor auto-refreshes about every 30s', async () => {
    let hits = 0; admin.on('request', (r) => r.url().includes('/api/admin/monitor') && hits++);
    await admin.goto('/ops/monitor'); await admin.waitForSelector('[data-testid=monitor-in]'.replace('monitor-in', 'stat-clocked-in'));
    const first = hits; await admin.waitForTimeout(31500); ok(hits > first, `refetched (${first} -> ${hits})`);
  });

  // ---------------- SCREENSHOTS ----------------
  await admin.goto('/ops/monitor'); await admin.waitForSelector('[data-testid=stat-clocked-in]'); await admin.waitForTimeout(400); await shot(admin, '10-ops-monitor');
  await admin.goto('/time-bank'); await admin.waitForSelector('[data-testid=entry-row]'); await shot(admin, '11-time-bank-admin');
  await admin.click('[data-testid=clip-toggle]'); await admin.screenshot({ path: path.join(SHOTS, '12-sidebar-admin.png'), clip: { x: 0, y: 0, width: 280, height: 900 } });
  await va.goto('/time-bank'); await va.waitForSelector('[data-testid=clock-btn]'); await va.waitForTimeout(300); await shot(va, '13-time-bank-va');
  await va.screenshot({ path: path.join(SHOTS, '14-sidebar-va.png'), clip: { x: 0, y: 0, width: 280, height: 900 } });
  await admin.goto('/time-bank'); await admin.waitForSelector('[data-testid=live-row]').catch(() => {});
  await admin.goto('/ops/time-tracking'); await admin.waitForSelector('[data-testid=entry-row]'); await admin.screenshot({ path: path.join(SHOTS, '15-sidebar-admin-ops.png'), clip: { x: 0, y: 0, width: 280, height: 900 } });
} finally {
  await browser.close(); server.kill(); tgServer.close();
  ok(true);
}
await t('no uncaught page errors in browser', async () => { ok(consoleErrors.length === 0, consoleErrors.join(' | ')); });
await t('server log has no secrets/passwords', async () => { for (const s of [ADMIN_PW, SECRET, VA1.pw, VA2.pw, TG_TOKEN, TG_SECRET]) ok(!serverLog.includes(s), 'secret in log'); });
fs.writeFileSync(path.join(SHOTS, 'test-results.txt'), results.join('\n') + `\n\n${results.length - failed}/${results.length} passed\n`);
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
