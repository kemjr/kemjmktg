import { route, json, HttpError } from '@/lib/api.js';
import { createLinkCode } from '@/lib/chat.js';
import { tokenSet, hit } from '@/lib/telegram.js';
import { getStore } from '@/lib/store.js';

// A one-time code the user sends as "/link CODE" in the group (or to the bot) to link their Telegram.
export const POST = route({}, async ({ session }) => {
  if (!tokenSet()) throw new HttpError(409, 'Telegram is not connected yet. Ask the admin to connect Telegram.');
  if (!(await hit(`tg:coderate:${session.id}`, 5))) throw new HttpError(429, 'Too many codes. Wait a minute and try again.');
  const c = await createLinkCode(session);
  return json({ ...c, botUsername: (await getStore().get('tg:botUsername')) || null });
});
