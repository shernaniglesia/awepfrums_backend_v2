// const pool = require('../config/database');

// class RoomService {
//     async getAllRooms(includeArchived = false) {
//         let query = 'SELECT * FROM rooms';
//         const params = [];

//         if (!includeArchived || includeArchived === 'false') {
//             query += ' WHERE is_archived = FALSE';
//         }

//         query += ' ORDER BY room_name ASC';
//         const [rows] = await pool.query(query, params);
//         return rows;
//     }

//     async createRoom(roomData) {
//         const { room_name, status = 'available' } = roomData;
//         const conn = await pool.getConnection();

//         try {
//             await conn.beginTransaction();

//             const [existing] = await conn.query('SELECT id FROM rooms WHERE room_name = ?', [room_name]);
//             if (existing.length > 0) {
//                 throw new Error('A room with this name already exists.');
//             }

//             const [result] = await conn.query(
//                 'INSERT INTO rooms (room_name, status, is_archived) VALUES (?, ?, FALSE)',
//                 [room_name, status]
//             );

//             await conn.commit();
//             return { success: true, message: 'Room created successfully.', roomId: result.insertId };
//         } catch (err) {
//             await conn.rollback();
//             throw err;
//         } finally {
//             conn.release();
//         }
//     }

//     async updateRoom(roomId, updateData) {
//         const { room_name, status, is_archived } = updateData;
//         const conn = await pool.getConnection();

//         try {
//             await conn.beginTransaction();

//             const [rooms] = await conn.query('SELECT * FROM rooms WHERE id = ?', [roomId]);
//             if (rooms.length === 0) {
//                 throw new Error('Room not found.');
//             }

//             if (room_name) {
//                 const [existing] = await conn.query('SELECT id FROM rooms WHERE room_name = ? AND id != ?', [room_name, roomId]);
//                 if (existing.length > 0) {
//                     throw new Error('Another room with this name already exists.');
//                 }
//             }

//             await conn.query(
//                 `UPDATE rooms SET 
//           room_name = COALESCE(?, room_name), 
//           status = COALESCE(?, status), 
//           is_archived = COALESCE(?, is_archived) 
//          WHERE id = ?`,
//                 [room_name, status, is_archived, roomId]
//             );

//             await conn.commit();
//             return { success: true, message: 'Room updated successfully.' };
//         } catch (err) {
//             await conn.rollback();
//             throw err;
//         } finally {
//             conn.release();
//         }
//     }
// }

// module.exports = new RoomService();

const pool = require('../config/database');
const { logActivity } = require('../utils/logger');

async function recordLog(conn, ...args) {
    if (typeof logActivity === 'function') {
        await logActivity(conn, ...args);
    }
}

class RoomService {
    async getAllRooms(includeArchived = false) {
        let query = 'SELECT * FROM rooms';
        const params = [];

        if (!includeArchived || includeArchived === 'false') {
            query += ' WHERE is_archived = FALSE';
        }

        query += ' ORDER BY room_name ASC';
        const [rows] = await pool.query(query, params);
        return rows;
    }

    async createRoom(roomData, adminUserId = null, ip = null) {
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
                'CREATE_ROOM',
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

    async updateRoom(roomId, updateData, adminUserId = null, ip = null) {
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
                is_archived === true && !current.is_archived ? 'ARCHIVE_ROOM' : 'UPDATE_ROOM';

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