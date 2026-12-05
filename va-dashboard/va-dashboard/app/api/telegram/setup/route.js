// Admin-only Telegram Setup: status checklist, connect webhook, pick group, test message, unlink.
import { route, json, bad, str, HttpError } from '@/lib/api.js';
import { getStore } from '@/lib/store.js';
import { removeLink } from '@/lib/chat.js';
import { tg as rawTg, tokenSet, webhookSecret, chatTarget, hit, GROUP_PER_MINUTE } from '@/lib/telegram.js';

// Telegram errors become a readable 502 instead of a generic "Server error".
async function tg(method, params) {
  try { return await rawTg(method, params); } catch (e) { throw new HttpError(502, `Telegram: ${e.message}`); }
}

function webhookUrl(req) {
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host');
  const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host || '');
  return `${local ? 'http' : 'https'}://${host}/api/telegram/webhook`;
}

async function status(req) {
  const s = getStore();
  const out = { tokenSet: tokenSet(), expectedUrl: webhookUrl(req), bot: null, webhook: null, errors: {} };
  const target = await chatTarget();
  const chats = Object.values(await s.hgetall('tg:chats')).sort((a, b) => (b.lastSeen || '').localeCompare(a.lastSeen || ''));
  out.chat = { id: target.id, source: target.source, title: chats.find((c) => c.id === target.id)?.title || null };
  out.chats = chats;
  const [links, users] = await Promise.all([s.hgetall('tg:links'), s.hgetall('users')]);
  out.links = Object.values(links).map((l) => ({
    tgId: l.tgId, tgName: l.tgName, tgUsername: l.tgUsername, linkedAt: l.linkedAt,
    name: l.userId === 'admin' ? `${process.env.ADMIN_NAME || 'KemJ'} (Admin)` : users[l.userId]?.name || '(deleted VA)',
    vaId: l.userId === 'admin' ? null : users[l.userId]?.vaId || null,
  })).sort((a, b) => (a.vaId || '').localeCompare(b.vaId || ''));
  if (!out.tokenSet) return out;
  try {
    const me = await tg('getMe');
    out.bot = { username: me.username, name: me.first_name, canReadAll: !!me.can_read_all_group_messages, canJoinGroups: !!me.can_join_groups };
    if (me.username) await s.set('tg:botUsername', me.username);
  } catch (e) { out.errors.bot = e.message; }
  try {
    const w = await tg('getWebhookInfo');
    out.webhook = { url: w.url || '', connected: w.url === out.expectedUrl, pending: w.pending_update_count || 0,
      lastError: w.last_error_message || null, lastErrorAt: w.last_error_date ? new Date(w.last_error_date * 1000).toISOString() : null };
  } catch (e) { out.errors.webhook = e.message; }
  if (target.id) {
    try { const c = await tg('getChat', { chat_id: target.id }); out.chat.title = c.title || out.chat.title; }
    catch (e) { out.errors.chat = e.message; }
  }
  return out;
}

export const GET = route({ auth: 'admin' }, async ({ req }) => json(await status(req)));

export const POST = route({ auth: 'admin' }, async ({ req, body }) => {
  const s = getStore();
  const action = str(body.action, 20);
  if (action === 'unlink') {
    if (!(await removeLink(str(body.tgId, 30)))) throw new HttpError(404, 'Link not found');
    return json({ ok: true });
  }
  if (action === 'select') {
    const id = str(body.chatId, 30);
    if (!/^-\d+$/.test(id)) bad('Pick a detected group');
    if (!(await s.hget('tg:chats', id))) bad('That group has not been detected yet');
    await s.set('tg:chat', id);
    return json({ ok: true });
  }
  if (!tokenSet()) throw new HttpError(409, 'Add TELEGRAM_BOT_TOKEN in Vercel first, then redeploy.');
  if (action === 'webhook') {
    const url = webhookUrl(req);
    if (!url.startsWith('https://')) bad('Telegram needs an https:// address. Use the live site to connect the webhook.');
    await tg('setWebhook', { url, secret_token: webhookSecret(), allowed_updates: ['message'], max_connections: 10 });
    return json({ ok: true, url });
  }
  if (action === 'test') {
    const target = await chatTarget();
    if (!target.id) bad('Choose the group first');
    if (!(await hit('tg:rate', GROUP_PER_MINUTE))) throw new HttpError(429, 'Telegram rate limit. Wait a few seconds.');
    await tg('sendMessage', { chat_id: target.id, text: '✅ Test from the VA Dashboard. The Team Chat bridge is connected.' });
    return json({ ok: true });
  }
  bad('Unknown action');
});
