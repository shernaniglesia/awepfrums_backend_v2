const pool = require('../config/database');
const { logActivity } = require('../utils/logger');

class NotificationService {
    constructor() {
        // Map<number, Set<import('express').Response>>
        this.clientsByUser = new Map();
        this.heartbeatInterval = null;
        this.startHeartbeat();
    }

    startHeartbeat() {
        if (this.heartbeatInterval) return;
        this.heartbeatInterval = setInterval(() => {
            for (const [userId, resSet] of this.clientsByUser.entries()) {
                for (const res of resSet) {
                    try {
                        res.write(': heartbeat\n\n');
                    } catch (_) {
                        this.removeClient(userId, res);
                    }
                }
            }
        }, 25000);
    }

    addClient(userId, res) {
        const uid = Number(userId);
        if (!this.clientsByUser.has(uid)) {
            this.clientsByUser.set(uid, new Set());
        }
        this.clientsByUser.get(uid).add(res);
    }

    removeClient(userId, res) {
        const uid = Number(userId);
        const set = this.clientsByUser.get(uid);
        if (!set) return;
        set.delete(res);
        if (set.size === 0) {
            this.clientsByUser.delete(uid);
        }
    }

    pushToUser(userId, eventName, payload) {
        const uid = Number(userId);
        const set = this.clientsByUser.get(uid);
        if (!set || set.size === 0) return;

        const frame = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
        for (const res of set) {
            try {
                res.write(frame);
            } catch (_) {
                this.removeClient(uid, res);
            }
        }
    }

    formatTimestampManila(ts) {
        if (!ts) return '';
        return new Intl.DateTimeFormat('en-PH', {
            timeZone: 'Asia/Manila',
            year: 'numeric',
            month: 'short',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
        }).format(new Date(ts));
    }

    async createNotification(connOrPool, { userId, title, message, type = 'general' }) {
        const db = connOrPool && typeof connOrPool.query === 'function' ? connOrPool : pool;
        const uid = Number(userId);
        const safeTitle = String(title || 'Notification').slice(0, 150);
        const safeMessage = String(message || '');
        const safeType = String(type || 'general').slice(0, 60);

        const [result] = await db.query(
            `INSERT INTO notifications (user_id, title, message, type, is_read)
             VALUES (?, ?, ?, ?, FALSE)`,
            [uid, safeTitle, safeMessage, safeType]
        );

        const notification = {
            id: result.insertId,
            user_id: uid,
            title: safeTitle,
            message: safeMessage,
            type: safeType,
            is_read: false,
            created_at: new Date().toISOString(),
        };

        this.pushToUser(uid, 'notification', notification);
        return notification;
    }

    async getUserNotifications(userId, filters = {}) {
        const uid = Number(userId);
        const { status = '', type = '', search = '', limit = 100 } = filters;

        let sql = `
            SELECT id, user_id, title, message, type, is_read, created_at
            FROM notifications
            WHERE user_id = ?
        `;
        const params = [uid];

        if (status === 'unread') {
            sql += ' AND is_read = FALSE';
        } else if (status === 'read') {
            sql += ' AND is_read = TRUE';
        }

        if (type && String(type).trim()) {
            sql += ' AND type = ?';
            params.push(String(type).trim());
        }

        if (search && String(search).trim()) {
            const q = `%${String(search).trim()}%`;
            sql += ' AND (title LIKE ? OR message LIKE ? OR type LIKE ?)';
            params.push(q, q, q);
        }

        sql += ' ORDER BY created_at DESC, id DESC LIMIT ?';
        params.push(Math.min(Math.max(parseInt(limit, 10) || 100, 1), 500));

        const [rows] = await pool.query(sql, params);
        const [[unreadRow]] = await pool.query(
            'SELECT COUNT(*) AS unreadCount FROM notifications WHERE user_id = ? AND is_read = FALSE',
            [uid]
        );

        return {
            notifications: rows.map((r) => ({
                ...r,
                is_read: Boolean(r.is_read),
                formatted_date: this.formatTimestampManila(r.created_at),
            })),
            unreadCount: Number(unreadRow?.unreadCount || 0),
        };
    }

    async markAsRead(notificationId, userId) {
        const nid = Number(notificationId);
        const uid = Number(userId);

        const [rows] = await pool.query(
            'SELECT id, user_id, is_read FROM notifications WHERE id = ?',
            [nid]
        );
        if (rows.length === 0) {
            throw new Error('Notification not found.');
        }
        if (Number(rows[0].user_id) !== uid) {
            throw new Error('You are not authorized to modify this notification.');
        }

        await pool.query(
            'UPDATE notifications SET is_read = TRUE WHERE id = ? AND user_id = ?',
            [nid, uid]
        );

        return { success: true, message: 'Notification marked as read.' };
    }

    async markAllAsRead(userId, roleUsed = 'admin', ip = null) {
        const uid = Number(userId);
        const conn = await pool.getConnection();

        try {
            await conn.beginTransaction();

            const [result] = await conn.query(
                'UPDATE notifications SET is_read = TRUE WHERE user_id = ? AND is_read = FALSE',
                [uid]
            );

            // if (typeof logActivity === 'function' && result.affectedRows > 0) {
            //     await logActivity(
            //         conn,
            //         uid,
            //         roleUsed,
            //         'MARK_ALL_NOTIFICATIONS_READ',
            //         'notifications',
            //         uid,
            //         'All notifications marked as read.',
            //         ip
            //     );
            // }

            await conn.commit();
            return {
                success: true,
                message: 'All notifications marked as read.',
                updatedCount: result.affectedRows,
            };
        } catch (err) {
            await conn.rollback();
            throw err;
        } finally {
            conn.release();
        }
    }

    async deleteNotification(notificationId, userId) {
        const nid = Number(notificationId);
        const uid = Number(userId);

        const [rows] = await pool.query(
            'SELECT id, user_id FROM notifications WHERE id = ?',
            [nid]
        );
        if (rows.length === 0) {
            throw new Error('Notification not found.');
        }
        if (Number(rows[0].user_id) !== uid) {
            throw new Error('You are not authorized to delete this notification.');
        }

        await pool.query('DELETE FROM notifications WHERE id = ? AND user_id = ?', [nid, uid]);
        return { success: true, message: 'Notification deleted.' };
    }
}

module.exports = new NotificationService();