import { route, json, str, bad, HttpError } from '@/lib/api.js';
import { getStore } from '@/lib/store.js';
import { addMessage, chatVersion, recentMessages, presentMessage, senderLabel, MAX_LEN } from '@/lib/chat.js';
import { tg, tokenSet, chatTarget, formatOutgoing, hit, GROUP_PER_MINUTE, USER_PER_MINUTE } from '@/lib/telegram.js';

// GET /api/chat?v=<version>  -> cheap "nothing new" when the version hasn't moved.
export const GET = route({}, async ({ session, url }) => {
  const v = Number(url.searchParams.get('v') || -1);
  const ver = await chatVersion();
  const first = url.searchParams.get('v') === null;
  const out = { ver };
  if (first || ver !== v) out.messages = (await recentMessages(first ? 200 : 60)).map((m) => presentMessage(m, session));
  if (first) {
    const target = tokenSet() ? await chatTarget() : { id: null };
    out.telegram = { connected: tokenSet() && !!target.id, tokenSet: tokenSet() };
    const tgId = await getStore().hget('tg:linkof', session.id);
    const link = tgId ? await getStore().hget('tg:links', String(tgId)) : null;
    out.link = link ? { tgName: link.tgName, tgUsername: link.tgUsername, linkedAt: link.linkedAt } : null;
    out.botUsername = (await getStore().get('tg:botUsername')) || null;
  }
  return json(out);
});

export const POST = route({}, async ({ session, body }) => {
  const text = str(body.text, MAX_LEN + 1);
  if (!text) bad('Type a message first');
  if (text.length > MAX_LEN) bad(`Messages can be up to ${MAX_LEN} characters`);
  if (!(await hit(`chat:urate:${session.id}`, USER_PER_MINUTE))) throw new HttpError(429, 'You are sending messages too fast. Wait a few seconds and try again.');
  const who = senderLabel(session);
  let tgStatus = 'off', tgError;
  const target = tokenSet() ? await chatTarget() : { id: null };
  if (tokenSet() && target.id) {
    if (!(await hit('tg:rate', GROUP_PER_MINUTE))) throw new HttpError(429, 'Telegram allows about 20 messages a minute in the group. Wait a few seconds and try again.');
    try {
      await tg('sendMessage', { chat_id: target.id, text: formatOutgoing(who, text), parse_mode: 'HTML', link_preview_options: { is_disabled: true } });
      tgStatus = 'sent';
    } catch (e) { tgStatus = 'failed'; tgError = e.retryAfter ? `Telegram asked us to slow down (${e.retryAfter}s)` : e.message; }
  }
  const msg = await addMessage({ source: 'dashboard', userId: session.id, ...who, text, tg: tgStatus });
  return json({ message: presentMessage(msg, session), tgError: tgError || null }, 201);
});
