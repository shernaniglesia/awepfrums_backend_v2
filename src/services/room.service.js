const pool = require('../config/database');
const { logActivity } = require('../utils/logger');

async function recordLog(conn, ...args) {
    if (typeof logActivity === 'function') {
        await logActivity(conn, ...args);
    }
}

class RoomService {
    async getAllRooms(filters = {}) {
        let includeArchived = false;
        let page = 1;
        let limit = 10;
        let search = '';

        if (typeof filters === 'boolean' || typeof filters === 'string') {
            includeArchived = filters === true || filters === 'true';
        } else if (filters && typeof filters === 'object') {
            includeArchived = filters.includeArchived === true || filters.includeArchived === 'true';
            page = parseInt(filters.page, 10) || 1;
            limit = parseInt(filters.limit, 10) || 10;
            search = String(filters.search || '').trim();
        }

        const offset = (page - 1) * limit;

        let query = 'SELECT * FROM rooms WHERE 1=1';
        const queryParams = [];

        if (!includeArchived) {
            query += ' AND is_archived = FALSE';
        }

        if (search) {
            query += ' AND (room_name LIKE ? OR building LIKE ?)';
            queryParams.push(`%${search}%`, `%${search}%`);
        }

        const [allMatchingRows] = await pool.query(query, queryParams);
        const total = allMatchingRows.length;

        query += ' ORDER BY room_name ASC LIMIT ? OFFSET ?';
        queryParams.push(limit, offset);

        const [rows] = await pool.query(query, queryParams);

        return { data: rows, total };
    }

    async createRoom(roomData, adminUserId, ip = null) {
        const { room_name, status = 'available' } = roomData;
        const conn = await pool.getConnection();

        try {
            await conn.beginTransaction();

            const [existing] = await conn.query('SELECT id FROM rooms WHERE room_name = ?', [room_name]);
            if (existing.length > 0) {
                throw new Error('A room with this name already exists.');
            }

            const [result] = await conn.query(
                'INSERT INTO rooms (room_name, status, is_archived) VALUES (?, ?, FALSE)',
                [room_name, status]
            );

            await recordLog(
                conn,
                adminUserId,
                'admin',
                'ROOM_CREATED',
                'rooms',
                result.insertId,
                `Created room (${room_name}).`,
                ip
            );

            await conn.commit();
            return { success: true, message: 'Room created successfully.', roomId: result.insertId };
        } catch (err) {
            await conn.rollback();
            throw err;
        } finally {
            conn.release();
        }
    }

    async updateRoom(roomId, updateData, adminUserId, ip = null) {
        const { room_name, status, is_archived } = updateData;
        const conn = await pool.getConnection();

        try {
            await conn.beginTransaction();

            const [rooms] = await conn.query('SELECT * FROM rooms WHERE id = ?', [roomId]);
            if (rooms.length === 0) {
                throw new Error('Room not found.');
            }
            const current = rooms[0];

            if (room_name) {
                const [existing] = await conn.query(
                    'SELECT id FROM rooms WHERE room_name = ? AND id != ?',
                    [room_name, roomId]
                );
                if (existing.length > 0) {
                    throw new Error('Another room with this name already exists.');
                }
            }

            await conn.query(
                `UPDATE rooms
             SET room_name = COALESCE(?, room_name),
                 status = COALESCE(?, status),
                 is_archived = COALESCE(?, is_archived)
             WHERE id = ?`,
                [room_name, status, is_archived, roomId]
            );

            const targetName = room_name || current.room_name;
            const changes = [];

            if (room_name && room_name !== current.room_name) {
                changes.push(`name from "${current.room_name}" to "${room_name}"`);
            }
            if (status && status !== current.status) {
                changes.push(`status from "${current.status}" to "${status}"`);
            }

            let action = 'ROOM_UPDATED';
            let details = `Updated room ("${targetName}").`;

            if (is_archived === true && !current.is_archived) {
                action = 'ROOM_ARCHIVED';
                details = `Archived room (${targetName}).`;
            } else if (is_archived === false && Boolean(current.is_archived)) {
                action = 'ROOM_UNARCHIVED';
                details = `Restored archived room ("${targetName}").`;
            }

            if (action === 'ROOM_UPDATED') {
                details += changes.length ? ` — changed ${changes.join('; ')}.` : '.';
            } else if (changes.length) {
                details += ` Also changed ${changes.join('; ')}.`;
            }

            await recordLog(
                conn,
                adminUserId,
                'admin',
                action,
                'rooms',
                Number(roomId),
                details,
                ip
            );

            await conn.commit();
            return { success: true, message: 'Room updated successfully.' };
        } catch (err) {
            await conn.rollback();
            throw err;
        } finally {
            conn.release();
        }
    }
}

module.exports = new RoomService();