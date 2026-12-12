// const pool = require('../config/database');
// const bcrypt = require('bcryptjs');

// class UserService {
//     async getAllUsers(filters) {
//         let { page = 1, limit = 10, search = '', role = '', status = '' } = filters;
//         page = parseInt(page, 10);
//         limit = parseInt(limit, 10);
//         const offset = (page - 1) * limit;

//         let query = `
//       SELECT DISTINCT u.id, u.first_name, u.last_name, u.email, u.status, u.created_at,
//              GROUP_CONCAT(r.name) as roles_csv
//       FROM users u
//       LEFT JOIN user_roles ur ON u.id = ur.user_id
//       LEFT JOIN roles r ON ur.role_id = r.id
//       WHERE 1=1
//     `;
//         const queryParams = [];

//         if (search) {
//             query += ` AND (u.first_name LIKE ? OR u.last_name LIKE ? OR u.email LIKE ?)`;
//             queryParams.push(`%${search}%`, `%${search}%`, `%${search}%`);
//         }

//         if (status) {
//             query += ` AND u.status = ?`;
//             queryParams.push(status);
//         }

//         query += ` GROUP BY u.id`;

//         if (role) {
//             query += ` HAVING roles_csv LIKE ?`;
//             queryParams.push(`%${role}%`);
//         }

//         // Get total count for pagination
//         const countQuery = `SELECT COUNT(DISTINCT u.id) as total FROM users u LEFT JOIN user_roles ur ON u.id = ur.user_id LEFT JOIN roles r ON ur.role_id = r.id WHERE 1=1 ${search ? 'AND (u.first_name LIKE ? OR u.last_name LIKE ? OR u.email LIKE ?)' : ''} ${status ? 'AND u.status = ?' : ''}`;
//         // Simplified count execution or fetch all matching rows for pagination slice
//         const [allMatchingRows] = await pool.query(query, queryParams);
//         const total = allMatchingRows.length;

//         // Apply pagination
//         query += ` ORDER BY u.created_at DESC LIMIT ? OFFSET ?`;
//         queryParams.push(limit, offset);

//         const [rows] = await pool.query(query, queryParams);

//         const users = rows.map(row => ({
//             ...row,
//             roles: row.roles_csv ? row.roles_csv.split(',') : []
//         }));

//         return { data: users, total };
//     }

//     async createUser(userData, adminUserId) {
//         const { first_name, last_name, email, password, roles, status = 'active' } = userData;
//         const conn = await pool.getConnection();

//         try {
//             await conn.beginTransaction();

//             const [existing] = await conn.query('SELECT id FROM users WHERE email = ?', [email]);
//             if (existing.length > 0) throw new Error('Email is already registered.');

//             const passwordHash = await bcrypt.hash(password, 10);
//             const [result] = await conn.query(
//                 `INSERT INTO users (first_name, last_name, email, password_hash, status, is_email_verified) VALUES (?, ?, ?, ?, ?, TRUE)`,
//                 [first_name, last_name, email, passwordHash, status]
//             );
//             const userId = result.insertId;

//             if (roles && roles.length > 0) {
//                 for (const roleName of roles) {
//                     const [roleRow] = await conn.query('SELECT id FROM roles WHERE name = ?', [roleName]);
//                     if (roleRow.length > 0) {
//                         await conn.query('INSERT INTO user_roles (user_id, role_id) VALUES (?, ?)', [userId, roleRow[0].id]);
//                     }
//                 }
//             }

//             await conn.commit();
//             return { success: true, message: 'User created successfully.', userId };
//         } catch (err) {
//             await conn.rollback();
//             throw err;
//         } finally {
//             conn.release();
//         }
//     }

//     async updateUser(userId, updateData, adminUserId) {
//         const { first_name, last_name, email, roles, status, reason } = updateData;
//         const conn = await pool.getConnection();

//         try {
//             await conn.beginTransaction();

//             const [userRows] = await conn.query('SELECT * FROM users WHERE id = ?', [userId]);
//             if (userRows.length === 0) throw new Error('User not found.');

//             if (first_name || last_name || email || status) {
//                 await conn.query(
//                     `UPDATE users SET first_name = COALESCE(?, first_name), last_name = COALESCE(?, last_name), email = COALESCE(?, email), status = COALESCE(?, status) WHERE id = ?`,
//                     [first_name, last_name, email, status, userId]
//                 );
//             }

//             if (roles) {
//                 await conn.query('DELETE FROM user_roles WHERE user_id = ?', [userId]);
//                 for (const roleName of roles) {
//                     const [roleRow] = await conn.query('SELECT id FROM roles WHERE name = ?', [roleName]);
//                     if (roleRow.length > 0) {
//                         await conn.query('INSERT INTO user_roles (user_id, role_id) VALUES (?, ?)', [userId, roleRow[0].id]);
//                     }
//                 }
//             }

//             await conn.commit();
//             return { success: true, message: 'User updated successfully.' };
//         } catch (err) {
//             await conn.rollback();
//             throw err;
//         } finally {
//             conn.release();
//         }
//     }
// }

// module.exports = new UserService();

const pool = require('../config/database');
const bcrypt = require('bcryptjs');
const { logActivity } = require('../utils/logger');

async function recordLog(conn, ...args) {
    if (typeof logActivity === 'function') {
        await logActivity(conn, ...args);
    }
}

class UserService {
    async getAllUsers(filters) {
        let { page = 1, limit = 10, search = '', role = '', status = '' } = filters;
        page = parseInt(page, 10) || 1;
        limit = parseInt(limit, 10) || 10;
        const offset = (page - 1) * limit;

        let query = `
          SELECT DISTINCT u.id, u.first_name, u.last_name, u.email, u.status, u.created_at,
                 GROUP_CONCAT(r.name) as roles_csv
          FROM users u
          LEFT JOIN user_roles ur ON u.id = ur.user_id
          LEFT JOIN roles r ON ur.role_id = r.id
          WHERE 1=1
        `;
        const queryParams = [];

        if (search) {
            query += ` AND (u.first_name LIKE ? OR u.last_name LIKE ? OR u.email LIKE ?)`;
            queryParams.push(`%${search}%`, `%${search}%`, `%${search}%`);
        }

        if (status) {
            query += ` AND u.status = ?`;
            queryParams.push(status);
        }

        query += ` GROUP BY u.id`;

        if (role) {
            query += ` HAVING roles_csv LIKE ?`;
            queryParams.push(`%${role}%`);
        }

        const [allMatchingRows] = await pool.query(query, queryParams);
        const total = allMatchingRows.length;

        query += ` ORDER BY u.created_at DESC LIMIT ? OFFSET ?`;
        queryParams.push(limit, offset);

        const [rows] = await pool.query(query, queryParams);

        const users = rows.map(row => ({
            ...row,
            roles: row.roles_csv ? row.roles_csv.split(',') : []
        }));

        return { data: users, total };
    }

    async createUser(userData, adminUserId, ip = null) {
        const { first_name, last_name, email, password, roles = [], status = 'active' } = userData;
        const conn = await pool.getConnection();

        try {
            await conn.beginTransaction();

            const [existing] = await conn.query('SELECT id FROM users WHERE email = ?', [email]);
            if (existing.length > 0) throw new Error('Email is already registered.');

            const passwordHash = await bcrypt.hash(password, 10);
            const [result] = await conn.query(
                `INSERT INTO users (first_name, last_name, email, password_hash, status, is_email_verified)
                 VALUES (?, ?, ?, ?, ?, TRUE)`,
                [first_name, last_name, email, passwordHash, status]
            );
            const userId = result.insertId;

            const assignedRoles = [];
            if (Array.isArray(roles) && roles.length > 0) {
                for (const roleName of roles) {
                    const [roleRow] = await conn.query('SELECT id FROM roles WHERE name = ?', [roleName]);
                    if (roleRow.length > 0) {
                        await conn.query(
                            'INSERT INTO user_roles (user_id, role_id) VALUES (?, ?)',
                            [userId, roleRow[0].id]
                        );
                        assignedRoles.push(roleName);
                    }
                }
            }

            await recordLog(
                conn,
                adminUserId,
                'admin',
                'CREATE_USER',
                'users',
                userId,
                { first_name, last_name, email, roles: assignedRoles, status },
                ip
            );

            await conn.commit();
            return { success: true, message: 'User created successfully.', userId };
        } catch (err) {
            await conn.rollback();
            throw err;
        } finally {
            conn.release();
        }
    }

    async updateUser(userId, updateData, adminUserId, ip = null) {
        const { first_name, last_name, email, roles, status, reason } = updateData;
        const conn = await pool.getConnection();

        try {
            await conn.beginTransaction();

            const [userRows] = await conn.query('SELECT * FROM users WHERE id = ?', [userId]);
            if (userRows.length === 0) throw new Error('User not found.');
            const current = userRows[0];

            if (first_name || last_name || email || status) {
                await conn.query(
                    `UPDATE users
                     SET first_name = COALESCE(?, first_name),
                         last_name = COALESCE(?, last_name),
                         email = COALESCE(?, email),
                         status = COALESCE(?, status)
                     WHERE id = ?`,
                    [first_name, last_name, email, status, userId]
                );
            }

            const updatedRoles = [];
            if (Array.isArray(roles)) {
                await conn.query('DELETE FROM user_roles WHERE user_id = ?', [userId]);
                for (const roleName of roles) {
                    const [roleRow] = await conn.query('SELECT id FROM roles WHERE name = ?', [roleName]);
                    if (roleRow.length > 0) {
                        await conn.query(
                            'INSERT INTO user_roles (user_id, role_id) VALUES (?, ?)',
                            [userId, roleRow[0].id]
                        );
                        updatedRoles.push(roleName);
                    }
                }
            }

            let action = 'UPDATE_USER';
            if (status && status !== current.status) {
                if (status === 'archived') action = 'ARCHIVE_USER';
                else if (status === 'restricted') action = 'RESTRICT_USER';
                else if (status === 'active' && current.status !== 'active') action = 'ACTIVATE_USER';
            }

            await recordLog(
                conn,
                adminUserId,
                'admin',
                action,
                'users',
                Number(userId),
                {
                    ...(first_name !== undefined && { first_name }),
                    ...(last_name !== undefined && { last_name }),
                    ...(email !== undefined && { email }),
                    ...(status !== undefined && { previousStatus: current.status, status }),
                    ...(Array.isArray(roles) && { roles: updatedRoles }),
                    ...(reason ? { reason } : {}),
                },
                ip
            );

            await conn.commit();
            return { success: true, message: 'User updated successfully.' };
        } catch (err) {
            await conn.rollback();
            throw err;
        } finally {
            conn.release();
        }
    }
}

module.exports = new UserService();