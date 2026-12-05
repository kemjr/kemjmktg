// Telegram Bot API helpers (official HTTP Bot API). The token is NEVER logged or returned to clients.
import crypto from 'node:crypto';
import { getStore } from './store.js';
import { sessionSecret } from './token.js';

const API_BASE = () => (process.env.TELEGRAM_API_BASE || 'https://api.telegram.org').replace(/\/+$/, '');
export const botToken = () => (process.env.TELEGRAM_BOT_TOKEN || '').trim();
export const tokenSet = () => /^\d+:[A-Za-z0-9_-]{20,}$/.test(botToken());
export const botId = () => (tokenSet() ? botToken().split(':')[0] : null);

// Telegram allows ~20 messages per minute from a bot into one group.
export const GROUP_PER_MINUTE = 20;
export const USER_PER_MINUTE = 10;

// Webhook secret: TELEGRAM_WEBHOOK_SECRET if set, else derived from SESSION_SECRET (one fewer setting).
export function webhookSecret() {
  const s = (process.env.TELEGRAM_WEBHOOK_SECRET || '').trim();
  if (/^[A-Za-z0-9_-]{16,256}$/.test(s)) return s;
  return crypto.createHmac('sha256', sessionSecret()).update('telegram-webhook-v1').digest('base64url');
}
export function checkWebhookSecret(header) {
  const a = Buffer.from(String(header || '')), b = Buffer.from(webhookSecret());
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export class TgError extends Error { constructor(msg, code, retryAfter) { super(msg); this.code = code; this.retryAfter = retryAfter; } }
const scrub = (s) => { const t = botToken(); return t ? String(s).split(t).join('[token]') : String(s); };

// Call a Bot API method. Throws TgError with a scrubbed message.
export async function tg(method, params = {}) {
  if (!tokenSet()) throw new TgError('Telegram bot token is not set', 0);
  let res, data;
  try {
    res = await fetch(`${API_BASE()}/bot${botToken()}/${method}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(params),
      cache: 'no-store', signal: AbortSignal.timeout(8000),
    });
    data = await res.json();
  } catch (e) {
    throw new TgError(scrub(`Could not reach Telegram (${e?.name === 'TimeoutError' ? 'timeout' : 'network error'})`), -1);
  }
  if (!data?.ok) throw new TgError(scrub(data?.description || `Telegram error ${res.status}`), data?.error_code || res.status, data?.parameters?.retry_after);
  return data.result;
}

export const escHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// "Lyssa, VA-001: hello" with the label in bold (HTML parse mode).
export function formatOutgoing({ name, vaId }, text) {
  const label = vaId ? `${name}, ${vaId}` : name;
  return `<b>${escHtml(label)}:</b> ${escHtml(text)}`;
}
export function tgDisplayName(from = {}) {
  const n = [from.first_name, from.last_name].filter(Boolean).join(' ').trim();
  return n || (from.username ? '@' + from.username : 'Telegram user');
}
// "/link ABC123" or "/link@SomeBot ABC123" -> "ABC123"
export function parseLinkCommand(text) {
  const m = /^\/link(?:@[A-Za-z0-9_]+)?(?:\s+([A-Za-z0-9]{4,12}))?\s*$/i.exec(String(text || '').trim());
  return m ? (m[1] || '').toUpperCase() : null;
}

// ---- chat selection: env TELEGRAM_CHAT_ID overrides the admin's pick saved in Redis ----
export async function chatTarget() {
  const env = (process.env.TELEGRAM_CHAT_ID || '').trim();
  if (/^-?\d+$/.test(env)) return { id: env, source: 'env' };
  const picked = await getStore().get('tg:chat');
  if (picked) return { id: String(picked), source: 'dashboard' };
  return { id: null, source: null };
}

// Fixed-window per-minute counter. Returns true if under the limit (and counts this hit).
export async function hit(key, limit) {
  const s = getStore();
  const k = `${key}:${Math.floor(Date.now() / 60000)}`;
  const n = await s.incr(k);
  if (n === 1) await s.expire(k, 120);
  return n <= limit;
}
