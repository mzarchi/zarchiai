
import { db } from 'sdk';
import { memberLogs } from '../schema.js';

export default async function () {
    const rows = await db.select()
        .from(memberLogs)
        .all();

    return {
        version: 1,
        backup_date: new Date().toISOString(),
        tables: {
            member_logs: rows.map(row => ({
                id: row.id,
                userId: row.userId,
                join: row.join ? new Date(row.join).toISOString() : null,
                left: row.left ? new Date(row.left).toISOString() : null,
            })),
        },
    };
}
