import { api, db, InputFile } from 'sdk';
import { memberLogs } from '../schema.js';
import { isNotNull } from 'sdk/db';
import { ADMIN_CHAT_ID } from '../lib/config.js';

const TARGET_CHANNEL_ID = '@MohammadZarchi';
const BACKUP_CHANNEL_ID = -1005803999150;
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

async function sendDatabaseBackup() {
  const rows = await db
    .select()
    .from(memberLogs)
    .all();

  const backup = {
    version: 1,
    backup_date: new Date().toISOString(),
    tables: {
      member_logs: rows,
    },
  };

  const bytes = new TextEncoder().encode(
    JSON.stringify(backup, null, 2)
  );

  const file = new InputFile(
    bytes,
    'member_logs_backup.json',
    { type: 'application/json' }
  );

  await api.sendDocument({
    chat_id: BACKUP_CHANNEL_ID,
    document: file,
    caption: `Database Backup\nRecords: ${rows.length}`,
  });

  return rows.length;
}

export default async function (message) {
  if (message.from && message.from.id !== ADMIN_CHAT_ID) {
    await forwardUserMessageToAdmin(message);
    return;
  }

  if (message.from?.id !== ADMIN_CHAT_ID) return;
  if (typeof message.text !== 'string') return;

  const text = message.text.trim();

  if (text === '/backup') {
    try {
      const count = await sendDatabaseBackup();

      await api.sendMessage({
        chat_id: ADMIN_CHAT_ID,
        text: `Backup sent successfully.\nRecords: ${count}`,
      });
    } catch (err) {
      console.error('Backup failed:', err);

      await api.sendMessage({
        chat_id: ADMIN_CHAT_ID,
        text: `Backup failed:\n${String(err)}`,
      });
    }
    return;
  }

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

  if (text === '/cleanupleft') {
    try {
      const leftRows = await db
        .select({ id: memberLogs.id })
        .from(memberLogs)
        .where(isNotNull(memberLogs.left))
        .all();

      if (leftRows.length === 0) {
        await api.sendMessage({
          chat_id: ADMIN_CHAT_ID,
          text: 'No left records to delete.',
        });
        return;
      }

      await db.delete(memberLogs)
        .where(isNotNull(memberLogs.left))
        .run();

      await api.sendMessage({
        chat_id: ADMIN_CHAT_ID,
        text: `Deleted ${leftRows.length} left record(s).`,
      });
    } catch (err) {
      console.error('Cleanup failed:', err);

      await api.sendMessage({
        chat_id: ADMIN_CHAT_ID,
        text: `Cleanup failed:\n${String(err)}`,
      });
    }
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