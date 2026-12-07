// tgcloud/handlers/chat_member.js
import { api, db } from 'sdk';
import { eq, and, isNull } from 'sdk/db';
import { memberLogs } from '../schema.js';
import { LOG_CHANNEL_ID } from '../lib/config.js';

const MEMBER_STATUSES = ['member', 'administrator', 'creator', 'restricted'];
const TARGET_CHANNEL = 'MohammadZarchi';

function getTehranDateTime(dateInput = new Date()) {
  const date = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tehran',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(dateInput);

  const time = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Tehran',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).format(dateInput);

  return { date, time };
}

function formatDuration(totalSeconds) {
  if (totalSeconds < 0) totalSeconds = 0;

  const totalMinutes = Math.floor(totalSeconds / 60);
  const days = Math.floor(totalMinutes / (24 * 60));
  const hours = Math.floor((totalMinutes % (24 * 60)) / 60);
  const minutes = totalMinutes % 60;

  const hh = String(hours).padStart(2, '0');
  const mm = String(minutes).padStart(2, '0');

  return days > 0 ? `${days}d ${hh}:${mm}` : `${hh}:${mm}`;
}

function profileKeyboard(userId) {
  return {
    inline_keyboard: [[{ text: 'Show Profile', url: `tg://user?id=${userId}` }]],
  };
}

function buildNotice(title, { userId, fullName, username, time, date, channelUsername, durationText = '' }) {
  return (
    `${title}\n` +
    `User ID: #ci${userId}\n` +
    `Fullname: ${fullName}\n` +
    `Username: ${username}\n` +
    `Time: ${time} (Tehran)\n` +
    `Date: ${date}\n` +
    durationText +
    `Channel: ${channelUsername}`
  );
}

export default async function (chatMemberUpdated) {
  const { chat, old_chat_member, new_chat_member, date: eventUnix } = chatMemberUpdated;

  if (chat.username !== TARGET_CHANNEL) return;

  const user = new_chat_member.user;
  const wasMember = MEMBER_STATUSES.includes(old_chat_member.status);
  const isMember = MEMBER_STATUSES.includes(new_chat_member.status);

  if (wasMember === isMember) return;

  const fullName = [user.first_name, user.last_name].filter(Boolean).join(' ').trim() || 'no name';
  const username = user.username ? `@${user.username}` : 'no username';
  const userId = String(user.id);
  const channelUsername = `@${chat.username}`;

  const eventTime = new Date(eventUnix * 1000);
  const { date, time } = getTehranDateTime(eventTime);
  const replyMarkup = profileKeyboard(userId);
  const info = { userId, fullName, username, time, date, channelUsername };

  if (!wasMember && isMember) {
    await db.insert(memberLogs).values({
      userId,
      join: eventTime,
    }).run();

    await api.sendMessage({
      chat_id: LOG_CHANNEL_ID,
      text: buildNotice('#Join Member Notice!', info),
      reply_markup: replyMarkup,
    });
    return;
  }

  if (wasMember && !isMember) {
    const openRows = await db.select().from(memberLogs)
      .where(and(eq(memberLogs.userId, userId), isNull(memberLogs.left)))
      .all();

    const open = openRows
      .filter((r) => r.join)
      .sort((a, b) => new Date(b.join) - new Date(a.join))[0];

    let durationText;

    if (open) {
      await db.update(memberLogs)
        .set({ left: eventTime })
        .where(eq(memberLogs.id, open.id))
        .run();

      const durationSeconds = Math.floor((eventTime.getTime() - new Date(open.join).getTime()) / 1000);
      durationText = `Duration: ${formatDuration(durationSeconds)}\n`;
    } else {
      durationText = `Duration: (no join record)\n`;
    }

    await api.sendMessage({
      chat_id: LOG_CHANNEL_ID,
      text: buildNotice('#Left Member Notice!', { ...info, durationText }),
      reply_markup: replyMarkup,
    });
  }
}