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
                'Create room',
                'rooms',
                result.insertId,
                { room_name, status },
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

            const action =
                is_archived === true && !current.is_archived ? 'Archive room' : 'Update room';

            await recordLog(
                conn,
                adminUserId,
                'admin',
                action,
                'rooms',
                Number(roomId),
                {
                    ...updateData,
                    previousStatus: current.status,
                    previousArchived: Boolean(current.is_archived),
                },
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