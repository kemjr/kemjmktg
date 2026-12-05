// Public endpoint Telegram calls with new messages. Verified by the secret_token header.
import { NextResponse } from 'next/server';
import { getStore } from '@/lib/store.js';
import { addMessage, consumeLinkCode, saveLink, senderLabel } from '@/lib/chat.js';
import { checkWebhookSecret, chatTarget, tg, botId, tgDisplayName, parseLinkCommand, escHtml, hit, GROUP_PER_MINUTE } from '@/lib/telegram.js';

const ok = () => NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
const MEDIA = [['photo', '📷 Photo'], ['video', '🎬 Video'], ['document', '📎 File'], ['voice', '🎤 Voice message'], ['audio', '🎵 Audio'], ['sticker', 'Sticker'], ['animation', 'GIF'], ['video_note', '🎥 Video message']];

async function reply(chatId, replyTo, html) {
  if (!(await hit('tg:rate', GROUP_PER_MINUTE))) return;
  try { await tg('sendMessage', { chat_id: chatId, text: html, parse_mode: 'HTML', reply_parameters: replyTo ? { message_id: replyTo, allow_sending_without_reply: true } : undefined }); } catch {}
}

async function labelFor(from) {
  const s = getStore();
  const link = await s.hget('tg:links', String(from.id));
  if (link) {
    if (link.userId === 'admin') return { linked: true, ...senderLabel({ id: 'admin', role: 'admin', name: process.env.ADMIN_NAME || 'KemJ' }) };
    const u = await s.hget('users', link.userId);
    if (u) return { linked: true, ...senderLabel({ id: u.id, role: 'va', name: u.name, vaId: u.vaId }) };
  }
  return { linked: false, name: tgDisplayName(from), vaId: null, role: null };
}

export async function POST(req) {
  if (!checkWebhookSecret(req.headers.get('x-telegram-bot-api-secret-token'))) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  let upd; try { upd = await req.json(); } catch { return ok(); }
  try {
    const s = getStore();
    if (upd?.update_id !== undefined) { // Telegram retries on errors: process each update once
      const k = `tg:upd:${upd.update_id}`;
      if (!(await s.setnx(k, 1))) return ok();
      await s.expire(k, 86400);
    }
    const m = upd?.message;
    if (!m || !m.chat || !m.from) return ok();
    const chat = m.chat, chatId = String(chat.id);
    const isGroup = chat.type === 'group' || chat.type === 'supergroup';
    if (isGroup) { // remember groups the bot is in, so the admin can pick one in Telegram Setup
      await s.hset('tg:chats', chatId, { id: chatId, title: chat.title || '(untitled group)', type: chat.type, lastSeen: new Date().toISOString() });
    }
    const target = await chatTarget();
    if (m.migrate_to_chat_id && target.source === 'dashboard' && target.id === chatId) { // group upgraded to supergroup
      await s.set('tg:chat', String(m.migrate_to_chat_id));
      await s.hdel('tg:chats', chatId);
      return ok();
    }
    if (m.from.is_bot || String(m.from.id) === botId()) return ok();
    const text = m.text ?? m.caption ?? '';

    const code = parseLinkCommand(m.text);
    if (code !== null) {
      if (!code) { await reply(chatId, m.message_id, 'To link your Telegram, open <b>Team Chat</b> on the VA dashboard, click <b>Link my Telegram</b>, then send <code>/link CODE</code> here.'); return ok(); }
      const userId = await consumeLinkCode(code);
      const u = userId === 'admin' ? { id: 'admin', role: 'admin', name: process.env.ADMIN_NAME || 'KemJ' } : userId ? await s.hget('users', userId) : null;
      if (!u || (u.id !== 'admin' && u.status !== 'active')) { await reply(chatId, m.message_id, '❌ That code is invalid or expired. Get a new one from Team Chat on the dashboard.'); return ok(); }
      await saveLink(u.id, m.from, tgDisplayName(m.from));
      const lbl = senderLabel(u.id === 'admin' ? u : { ...u, role: 'va' });
      await reply(chatId, m.message_id, `✅ Linked! Your messages will show as <b>${escHtml(lbl.vaId ? `${lbl.name}, ${lbl.vaId}` : lbl.name)}</b> on the dashboard.`);
      if (isGroup) { try { await tg('deleteMessage', { chat_id: chatId, message_id: m.message_id }); } catch {} } // best effort (needs admin)
      return ok();
    }
    if (chat.type === 'private') {
      if (/^\/start\b/i.test(text) || /^\/help\b/i.test(text)) await reply(chatId, null, 'Hi! I bridge the team group with the VA dashboard. To link your account, open <b>Team Chat</b> on the dashboard, click <b>Link my Telegram</b>, and send me <code>/link CODE</code>.');
      return ok();
    }
    if (!target.id || target.id !== chatId) return ok(); // only the selected group is mirrored
    // Forum groups: mirror General (no topic flag) plus topics named in TELEGRAM_TOPICS (default "actives").
    let topic = null;
    if (m.is_topic_message) {
      const tid = String(m.message_thread_id || '');
      const created = m.reply_to_message?.forum_topic_created?.name || m.forum_topic_created?.name || m.forum_topic_edited?.name;
      if (created && tid) await s.hset('tg:topics', tid, created);
      topic = created || (tid ? await s.hget('tg:topics', tid) : null);
      const allowed = String(process.env.TELEGRAM_TOPICS || 'actives').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
      if (!topic || !allowed.includes(String(topic).toLowerCase())) return ok();
    }
    let body = String(text).slice(0, 4000);
    const media = MEDIA.find(([k]) => m[k]);
    if (media) body = body ? `${media[1]}: ${body}` : `${media[1]} (open Telegram to view)`;
    if (!body) return ok();
    const who = await labelFor(m.from);
    await addMessage({ source: 'telegram', tgUserId: String(m.from.id), userId: who.linked ? (await s.hget('tg:links', String(m.from.id)))?.userId : null, name: who.name, vaId: who.vaId, role: who.role, text: body, topic: topic || 'General' });
  } catch (e) {
    console.error('telegram webhook error', e?.message);
  }
  return ok();
}
