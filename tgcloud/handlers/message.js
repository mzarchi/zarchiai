import { api, db } from 'sdk';
import { memberLogs } from '../schema.js';
import { ADMIN_CHAT_ID } from '../lib/config.js';

const TARGET_CHANNEL_ID = '@MohammadZarchi';
const CREATED_UNIX = 1612969454;

function daysAndHoursSinceCreation() {
  const nowUnix = Math.floor(Date.now() / 1000);
  const diffSeconds = nowUnix - CREATED_UNIX;
  const totalHours = Math.floor(diffSeconds / 3600);
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  return { days, hours };
}

function tehranDateTime(date = new Date()) {
  const time = date.toLocaleTimeString('en-GB', {
    timeZone: 'Asia/Tehran',
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const day = date.toLocaleDateString('en-CA', {
    timeZone: 'Asia/Tehran',
  });
  return { time, day };
}

async function forwardUserMessageToAdmin(message) {
  const from = message.from;
  const fullname = [from.first_name, from.last_name].filter(Boolean).join(' ') || '-';
  const username = from.username ? `@${from.username}` : '-';
  const { time, day } = tehranDateTime();

  const notice =
    `User ID: #ci${from.id}\n` +
    `Fullname: ${fullname}\n` +
    `Username: ${username}\n` +
    `Time: ${time} (Tehran)\n` +
    `Date: ${day}\n`;

  try {
    await api.sendMessage({
      chat_id: ADMIN_CHAT_ID,
      text: notice,
    });
    await api.forwardMessage({
      chat_id: ADMIN_CHAT_ID,
      from_chat_id: message.chat.id,
      message_id: message.message_id,
    });
  } catch (err) {
    console.error('Failed to forward user message to admin:', err);
  }
}

export default async function (message) {
  if (message.from && message.from.id !== ADMIN_CHAT_ID) {
    await forwardUserMessageToAdmin(message);
    return;
  }

  if (message.from?.id !== ADMIN_CHAT_ID) return;
  if (typeof message.text !== 'string') return;

  const text = message.text.trim();

  if (text === '/count') {
    const allRows = await db
      .select({ userId: memberLogs.userId })
      .from(memberLogs)
      .all();
    const uniqueUsers = new Set(allRows.map((r) => r.userId)).size;
    await api.sendMessage({
      chat_id: ADMIN_CHAT_ID,
      text: `Unique users in DB: ${uniqueUsers}\nTotal records: ${allRows.length}`,
    });
    return;
  }

  if (text === '/updatebio') {
    const { days, hours } = daysAndHoursSinceCreation();

    const formattedDays = days.toLocaleString('en-US');
    const uptime =
      hours === 0
        ? `${formattedDays} days`
        : `${formattedDays} days · ${hours} hours`;

    const description =
      `Researcher & Writer · @mhzarchi\n` +
      `Online since 2021/02/10 (1399/11/22)\n` +
      `Uptime: ${uptime}`;

    try {
      await api.setChatDescription({
        chat_id: TARGET_CHANNEL_ID,
        description,
      });
      await api.sendMessage({
        chat_id: ADMIN_CHAT_ID,
        text: `Channel bio updated successfully.\n\n${description}`,
      });
    } catch (err) {
      await api.sendMessage({
        chat_id: ADMIN_CHAT_ID,
        text: `Failed to update bio: ${String(err)}`,
      });
    }
    return;
  }
}