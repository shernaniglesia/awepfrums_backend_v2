const pool = require('../config/database');
const { logActivity } = require('../utils/logger');
const notificationService = require('./notification.service');

class EquipmentReservationService {
    normalizeTime(timeStr) {
        const str = String(timeStr).trim();
        return /^\d{2}:\d{2}$/.test(str) ? `${str}:00` : str;
    }

    formatDateManila(rawDate) {
        if (!rawDate) return '';
        if (typeof rawDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
            return rawDate;
        }
        return new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Manila',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
        }).format(new Date(rawDate));
    }

    getManilaNowParts() {
        const parts = new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Manila',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: false,
        }).formatToParts(new Date());

        const getPart = (type) => parts.find((p) => p.type === type)?.value || '00';
        const hour = getPart('hour') === '24' ? '00' : getPart('hour');
        const dateStr = `${getPart('year')}-${getPart('month')}-${getPart('day')}`;
        const timeStr = `${hour}:${getPart('minute')}:${getPart('second')}`;

        return {
            dateStr,
            timeStr,
            dateTimeStr: `${dateStr} ${timeStr}`,
        };
    }

    async hasLockedSlotConflict(conn, equipmentId, reservationDate, startTime, endTime, excludeId = null) {
        let sql = `
      SELECT id
      FROM equipment_reservations
      WHERE equipment_id = ?
        AND reservation_date = ?
        AND status IN ('reserved', 'checked_out')
        AND start_time < ?
        AND end_time > ?
    `;
        const params = [equipmentId, reservationDate, endTime, startTime];

        if (excludeId) {
            sql += ' AND id != ?';
            params.push(Number(excludeId));
        }

        sql += ' FOR UPDATE';
        const [rows] = await conn.query(sql, params);
        return rows.length > 0;
    }

    async getAllReservations(filters = {}) {
        const {
            search = '',
            status = '',
            date = '',
            equipment_id = '',
            user_id = '',
        } = filters;

        const page = Math.max(1, parseInt(filters.page, 10) || 1);
        const limit = Math.max(1, parseInt(filters.limit, 10) || 10);
        const offset = (page - 1) * limit;

        let sql = `
      SELECT
        er.id,
        er.equipment_id,
        er.user_id,
        er.reservation_date,
        er.start_time,
        er.end_time,
        er.purpose,
        er.status,
        er.created_at,
        er.updated_at,
        e.name AS equipment_name,
        e.category AS equipment_category,
        e.status AS equipment_status,
        CONCAT(u.first_name, ' ', u.last_name) AS borrower_name,
        u.email AS borrower_email
      FROM equipment_reservations er
      INNER JOIN equipments e ON er.equipment_id = e.id
      INNER JOIN users u ON er.user_id = u.id
      WHERE 1=1
    `;
        const params = [];

        if (search && String(search).trim()) {
            const q = `%${String(search).trim()}%`;
            sql += `
        AND (
          e.name LIKE ?
          OR e.category LIKE ?
          OR er.purpose LIKE ?
          OR u.email LIKE ?
          OR CONCAT(u.first_name, ' ', u.last_name) LIKE ?
        )
      `;
            params.push(q, q, q, q, q);
        }

        if (status && String(status).trim()) {
            sql += ' AND er.status = ?';
            params.push(String(status).trim());
        }

        if (date && String(date).trim()) {
            sql += ' AND er.reservation_date = ?';
            params.push(String(date).trim());
        }

        if (equipment_id && String(equipment_id).trim()) {
            sql += ' AND er.equipment_id = ?';
            params.push(Number(equipment_id));
        }

        if (user_id && String(user_id).trim()) {
            sql += ' AND er.user_id = ?';
            params.push(Number(user_id));
        }

        const [allMatchingRows] = await pool.query(sql, params);
        const total = allMatchingRows.length;

        sql += ' ORDER BY er.reservation_date DESC, er.start_time DESC, er.id DESC LIMIT ? OFFSET ?';
        const [rows] = await pool.query(sql, [...params, limit, offset]);

        const data = rows.map((row) => ({
            ...row,
            reservation_date: this.formatDateManila(row.reservation_date),
        }));

        return { data, total };
    }

    async createReservation(data, actor, ip) {
        const role = actor.role;
        if (role !== 'instructor' && role !== 'student') {
            throw new Error('Only instructors and students can reserve equipment.');
        }

        const userId = Number(actor.userId);
        const equipmentId = Number(data.equipment_id);
        const reservationDate = this.formatDateManila(data.reservation_date);
        const normStart = this.normalizeTime(data.start_time);
        const normEnd = this.normalizeTime(data.end_time);
        const purpose = data.purpose ? String(data.purpose).trim() : null;

        const manilaNow = this.getManilaNowParts();
        const OPERATING_START = '07:30:00';
        const OPERATING_END = '17:00:00';

        if (!/^\d{4}-\d{2}-\d{2}$/.test(reservationDate) || reservationDate !== manilaNow.dateStr) {
            throw new Error(
                `Equipment reservations are allowed for today (${manilaNow.dateStr} Asia/Manila) only.`
            );
        }

        if (!/^\d{2}:\d{2}:\d{2}$/.test(normStart) || !/^\d{2}:\d{2}:\d{2}$/.test(normEnd)) {
            throw new Error('Invalid start or end time format.');
        }

        if (normStart >= normEnd) {
            throw new Error('End time must be later than start time.');
        }

        if (normStart < OPERATING_START || normEnd > OPERATING_END) {
            throw new Error('Equipment reservations are only permitted between 07:30 and 17:00.');
        }

        if (normEnd <= manilaNow.timeStr) {
            throw new Error('Cannot reserve an equipment time slot that has already passed today.');
        }

        const conn = await pool.getConnection();
        try {
            await conn.beginTransaction();

            // Lock the equipment row so simultaneous reservations serialize cleanly
            const [equipRows] = await conn.query(
                'SELECT id, name, category, status, is_archived FROM equipments WHERE id = ? FOR UPDATE',
                [equipmentId]
            );
            if (equipRows.length === 0 || equipRows[0].is_archived) {
                throw new Error('Selected equipment is not available or has been archived.');
            }
            const equipment = equipRows[0];
            if (equipment.status === 'maintenance' || equipment.status === 'unavailable') {
                throw new Error(`Equipment "${equipment.name}" is currently ${equipment.status}.`);
            }

            // Check overlapping active reservations under the row lock
            const conflict = await this.hasLockedSlotConflict(
                conn,
                equipmentId,
                reservationDate,
                normStart,
                normEnd
            );
            if (conflict) {
                throw new Error(
                    `Conflict: "${equipment.name}" is already reserved or checked out on ${reservationDate} during this time slot.`
                );
            }

            const [result] = await conn.query(
                `INSERT INTO equipment_reservations
          (equipment_id, user_id, reservation_date, start_time, end_time, purpose, status)
         VALUES (?, ?, ?, ?, ?, ?, 'reserved')`,
                [equipmentId, userId, reservationDate, normStart, normEnd, purpose]
            );

            const startShort = normStart.slice(0, 5);
            const endShort = normEnd.slice(0, 5);
            const purposeSuffix = purpose ? ` Purpose: "${purpose}".` : '';

            await logActivity(
                conn,
                userId,
                role,
                'EQUIPMENT_RESERVED',
                'equipment_reservations',
                result.insertId,
                `Reserved equipment "${equipment.name}" for same-day use on ${reservationDate} (${startShort}–${endShort}).${purposeSuffix}`,
                ip
            );

            const [admins] = await conn.query(
                `SELECT u.id
         FROM users u
         JOIN user_roles ur ON u.id = ur.user_id
         JOIN roles r ON ur.role_id = r.id
         WHERE r.name = 'admin' AND u.status = 'active'`
            );

            await conn.commit();

            for (const admin of admins) {
                await notificationService.createNotification(null, {
                    userId: admin.id,
                    title: 'New Equipment Reservation',
                    message: `${equipment.name} reserved for ${reservationDate} (${normStart.slice(0, 5)} - ${normEnd.slice(0, 5)}).`,
                    type: 'equipment_reserved',
                });
            }

            return {
                success: true,
                message: 'Equipment reserved successfully.',
                reservationId: result.insertId,
            };
        } catch (err) {
            await conn.rollback();
            throw err;
        } finally {
            conn.release();
        }
    }

    async updateStatusByAdmin(reservationId, nextStatus, adminUserId, ip) {
        if (!['checked_out', 'returned'].includes(nextStatus)) {
            throw new Error('Admin can only update equipment reservation status to checked_out or returned.');
        }

        const resId = Number(reservationId);
        const conn = await pool.getConnection();

        try {
            await conn.beginTransaction();

            const [rows] = await conn.query(
                `SELECT er.*, e.name AS equipment_name
         FROM equipment_reservations er
         JOIN equipments e ON er.equipment_id = e.id
         WHERE er.id = ? FOR UPDATE`,
                [resId]
            );
            if (rows.length === 0) {
                throw new Error('Equipment reservation not found.');
            }
            const current = rows[0];

            // Lock equipment row to keep status transitions consistent
            await conn.query('SELECT id FROM equipments WHERE id = ? FOR UPDATE', [current.equipment_id]);

            if (nextStatus === 'checked_out') {
                if (current.status !== 'reserved') {
                    throw new Error(`Cannot mark as checked_out when status is "${current.status}".`);
                }
                const conflict = await this.hasLockedSlotConflict(
                    conn,
                    current.equipment_id,
                    this.formatDateManila(current.reservation_date),
                    current.start_time,
                    current.end_time,
                    resId
                );
                if (conflict) {
                    throw new Error('Cannot check out: another active reservation overlaps this time slot.');
                }
                await conn.query(
                    "UPDATE equipments SET status = 'in_use' WHERE id = ? AND status != 'maintenance'",
                    [current.equipment_id]
                );
            } else if (nextStatus === 'returned') {
                if (current.status !== 'checked_out') {
                    throw new Error(`Cannot mark as returned when status is "${current.status}".`);
                }
                const [otherCheckedOut] = await conn.query(
                    `SELECT id FROM equipment_reservations
           WHERE equipment_id = ? AND status = 'checked_out' AND id != ?`,
                    [current.equipment_id, resId]
                );
                if (otherCheckedOut.length === 0) {
                    await conn.query(
                        "UPDATE equipments SET status = 'available' WHERE id = ? AND status = 'in_use'",
                        [current.equipment_id]
                    );
                }
            }

            await conn.query(
                'UPDATE equipment_reservations SET status = ? WHERE id = ?',
                [nextStatus, resId]
            );

            const action =
                nextStatus === 'checked_out' ? 'EQUIPMENT_CHECKED_OUT' : 'EQUIPMENT_RETURNED';
            const dateStr = this.formatDateManila(current.reservation_date);
            const startShort = String(current.start_time || '').slice(0, 5);
            const endShort = String(current.end_time || '').slice(0, 5);
            const verb = nextStatus === 'checked_out' ? 'Checked out' : 'Returned';

            await logActivity(
                conn,
                Number(adminUserId),
                'admin',
                action,
                'equipment_reservations',
                resId,
                `${verb} equipment "${current.equipment_name}" for reservation #${resId} on ${dateStr} (${startShort}–${endShort}).`,
                ip
            );

            await conn.commit();

            await notificationService.createNotification(null, {
                userId: current.user_id,
                title: nextStatus === 'checked_out' ? 'Equipment Checked Out' : 'Equipment Returned',
                message: `Your reservation for "${current.equipment_name}" on ${this.formatDateManila(current.reservation_date)} is now marked as ${nextStatus}.`,
                type: nextStatus === 'checked_out' ? 'equipment_checked_out' : 'equipment_returned',
            });

            return {
                success: true,
                message: `Equipment reservation marked as ${nextStatus}.`,
            };
        } catch (err) {
            await conn.rollback();
            throw err;
        } finally {
            conn.release();
        }
    }

    async cancelReservation(reservationId, actor, ip) {
        const role = actor.role;
        if (role !== 'instructor' && role !== 'student') {
            throw new Error('Only instructors and students can cancel their equipment reservations.');
        }

        const userId = Number(actor.userId);
        const resId = Number(reservationId);
        const conn = await pool.getConnection();

        try {
            await conn.beginTransaction();

            const [rows] = await conn.query(
                `SELECT er.*, e.name AS equipment_name
             FROM equipment_reservations er
             LEFT JOIN equipments e ON er.equipment_id = e.id
             WHERE er.id = ? FOR UPDATE`,
                [resId]
            );
            if (rows.length === 0) {
                throw new Error('Equipment reservation not found.');
            }
            const current = rows[0];

            if (Number(current.user_id) !== userId) {
                throw new Error('You can only cancel your own equipment reservation.');
            }

            if (current.status !== 'reserved') {
                throw new Error(`Cannot cancel a reservation with status "${current.status}".`);
            }

            await conn.query(
                "UPDATE equipment_reservations SET status = 'cancelled' WHERE id = ?",
                [resId]
            );

            const equipLabel = current.equipment_name || `Equipment #${current.equipment_id}`;
            const dateStr = this.formatDateManila(current.reservation_date);
            const startShort = String(current.start_time || '').slice(0, 5);
            const endShort = String(current.end_time || '').slice(0, 5);

            await logActivity(
                conn,
                userId,
                role,
                'EQUIPMENT_RESERVATION_CANCELLED',
                'equipment_reservations',
                resId,
                `Cancelled equipment reservation #${resId} for "${equipLabel}" on ${dateStr} (${startShort}–${endShort}).`,
                ip
            );

            await conn.commit();

            return {
                success: true,
                message: 'Equipment reservation cancelled successfully.',
            };
        } catch (err) {
            await conn.rollback();
            throw err;
        } finally {
            conn.release();
        }
    }
}

module.exports = new EquipmentReservationService();