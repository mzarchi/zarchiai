import { api, db } from 'sdk';
import { eq, and, isNull } from 'sdk/db';
import { memberLogs } from '../schema.js';
import { LOG_CHANNEL_ID } from '../lib/config.js';

const TARGET_CHANNEL = 'MohammadZarchi';

// وضعیت‌هایی که به‌تنهایی نشان‌دهنده‌ی عضویت هستند
const ACTIVE_STATUSES = ['member', 'administrator', 'creator'];

// کاربر محدودشده فقط وقتی عضو است که is_member = true باشد
function isMember(member) {
  if (ACTIVE_STATUSES.includes(member.status)) return true;
  if (member.status === 'restricted') return member.is_member === true;
  return false;
}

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
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;

  const hh = String(hours).padStart(2, '0');
  const mm = String(minutes).padStart(2, '0');

  return days > 0 ? `${days}d ${hh}:${mm}` : `${hh}:${mm}`;
}

function profileKeyboard(userId) {
  return {
    inline_keyboard: [[
      { text: 'Show Profile', url: `tg://user?id=${userId}` }
    ]],
  };
}

function buildNotice(title, {
  recordId,
  userId,
  fullName,
  username,
  time,
  date,
  channelUsername,
  durationText = '',
}) {
  return (
    `${title}\n` +
    `Database ID: ${recordId}\n` +
    `User ID: #ci${userId}\n` +
    `Fullname: ${fullName}\n` +
    `Username: ${username}\n` +
    `Time: ${time} (Tehran)\n` +
    `Date: ${date}\n` +
    durationText +
    `Channel: ${channelUsername}`
  );
}

async function safeSend(options) {
  try {
    await api.sendMessage(options);
    return true;
  } catch (err) {
    console.error('sendMessage failed:', err);
    return false;
  }
}

export default async function (chatMemberUpdated) {
  const {
    chat,
    old_chat_member,
    new_chat_member,
    date: eventUnix,
  } = chatMemberUpdated;

  if (chat.username?.toLowerCase() !== TARGET_CHANNEL.toLowerCase()) return;

  const user = new_chat_member.user;

  const wasMember = isMember(old_chat_member);
  const isMemberNow = isMember(new_chat_member);

  if (wasMember === isMemberNow) return;

  const fullName = [
    user.first_name,
    user.last_name,
  ].filter(Boolean).join(' ').trim() || 'no name';

  const username = user.username ? `@${user.username}` : 'no username';
  const userId = String(user.id);
  const channelUsername = `@${chat.username}`;

  const eventTime = new Date(eventUnix * 1000);
  const { date, time } = getTehranDateTime(eventTime);

  const replyMarkup = profileKeyboard(userId);

  const info = {
    userId,
    fullName,
    username,
    time,
    date,
    channelUsername,
  };

  // Member joined
  if (!wasMember && isMemberNow) {
    const [inserted] = await db.insert(memberLogs)
      .values({
        userId,
        join: eventTime,
      })
      .returning();

    const recordId = inserted.id;

    await safeSend({
      chat_id: LOG_CHANNEL_ID,
      text: buildNotice('#JoinMemberNotice', {
        ...info,
        recordId,
      }),
      reply_markup: replyMarkup,
    });

    return;
  }

  // Member left
  if (wasMember && !isMemberNow) {
    // جدیدترین ردیف باز کاربر
    const [open] = await db.select()
      .from(memberLogs)
      .where(
        and(
          eq(memberLogs.userId, userId),
          isNull(memberLogs.left)
        )
      )
      .orderBy(memberLogs.join, 'desc')
      .limit(1)
      .all();

    let durationText = 'Duration: (no join record)\n';
    let recordId = 'Unknown';

    if (open) {
      recordId = open.id;

      const durationSeconds = Math.floor(
        (eventTime.getTime() - new Date(open.join).getTime()) / 1000
      );

      durationText = `Duration: ${formatDuration(durationSeconds)}\n`;
    }

    const sent = await safeSend({
      chat_id: LOG_CHANNEL_ID,
      text: buildNotice('#LeftMemberNotice', {
        ...info,
        recordId,
        durationText,
      }),
      reply_markup: replyMarkup,
    });

    // فقط بعد از ارسال موفق پیام، رکورد حذف می‌شود
    if (sent && open) {
      await db.delete(memberLogs)
        .where(eq(memberLogs.id, open.id))
        .run();
    }
  }
}