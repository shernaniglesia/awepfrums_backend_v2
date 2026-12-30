const pool = require('../config/database');
const { logActivity } = require('../utils/logger');

class EquipmentService {
    async getAllEquipment(filters = {}) {
        let includeArchived = false;
        let page = 1;
        let limit = 10;
        let search = '';
        let category = '';
        let status = '';

        if (typeof filters === 'boolean' || typeof filters === 'string') {
            includeArchived = filters === true || filters === 'true';
        } else if (filters && typeof filters === 'object') {
            includeArchived = filters.includeArchived === true || filters.includeArchived === 'true';
            page = Math.max(1, parseInt(filters.page, 10) || 1);
            limit = Math.max(1, parseInt(filters.limit, 10) || 10);
            search = String(filters.search || '').trim();
            category = String(filters.category || '').trim();
            status = String(filters.status || '').trim();
        }

        const offset = (page - 1) * limit;

        let query = 'SELECT * FROM equipments WHERE 1=1';
        const params = [];

        if (!includeArchived) {
            query += ' AND is_archived = FALSE';
        }

        if (search) {
            query += ' AND (name LIKE ? OR description LIKE ? OR category LIKE ?)';
            const q = `%${search}%`;
            params.push(q, q, q);
        }

        if (category) {
            query += ' AND category = ?';
            params.push(category);
        }

        if (status) {
            query += ' AND status = ?';
            params.push(status);
        }

        const [allMatchingRows] = await pool.query(query, params);
        const total = allMatchingRows.length;

        query += ' ORDER BY name ASC LIMIT ? OFFSET ?';
        const [rows] = await pool.query(query, [...params, limit, offset]);

        return { data: rows, total };
    }

    async createEquipment(data, adminUserId, ip) {
        const { name, category, description = null, status = 'available' } = data;
        const conn = await pool.getConnection();

        try {
            await conn.beginTransaction();

            const [existing] = await conn.query(
                'SELECT id FROM equipments WHERE name = ? AND is_archived = FALSE',
                [name]
            );
            if (existing.length > 0) {
                throw new Error('An active equipment item with this name already exists.');
            }

            const [result] = await conn.query(
                `INSERT INTO equipments (name, category, description, status, is_archived) 
         VALUES (?, ?, ?, ?, FALSE)`,
                [name, category, description || null, status]
            );

            if (typeof logActivity === 'function') {
                await logActivity(
                    conn,
                    adminUserId,
                    'admin',
                    'EQUIPMENT_CREATED',
                    'equipments',
                    result.insertId,
                    `Created equipment (${name}).`,
                    ip
                );
            }

            await conn.commit();
            return {
                success: true,
                message: 'Equipment added successfully.',
                equipmentId: result.insertId,
            };
        } catch (err) {
            await conn.rollback();
            throw err;
        } finally {
            conn.release();
        }
    }

    async updateEquipment(equipmentId, updateData, adminUserId, ip) {
        const { name, category, description, status, is_archived } = updateData;
        const conn = await pool.getConnection();

        try {
            await conn.beginTransaction();

            const [rows] = await conn.query('SELECT * FROM equipments WHERE id = ?', [equipmentId]);
            if (rows.length === 0) {
                throw new Error('Equipment not found.');
            }
            const current = rows[0];

            // Prevent archiving if item is currently in_use
            if (is_archived === true && current.status === 'in_use') {
                throw new Error('Cannot archive equipment that is currently in use.');
            }

            if (name && name !== current.name) {
                const [dup] = await conn.query(
                    'SELECT id FROM equipments WHERE name = ? AND id != ? AND is_archived = FALSE',
                    [name, equipmentId]
                );
                if (dup.length > 0) {
                    throw new Error('Another active equipment item already uses this name.');
                }
            }

            const nextDescription = description !== undefined ? (description || null) : current.description;
            const nextIsArchived = is_archived !== undefined ? is_archived : current.is_archived;

            await conn.query(
                `UPDATE equipments SET 
            name = COALESCE(?, name), 
            category = COALESCE(?, category), 
            description = ?, 
            status = COALESCE(?, status), 
            is_archived = ? 
            WHERE id = ?`,
                [name, category, nextDescription, status, nextIsArchived, equipmentId]
            );

            const targetName = name || current.name;
            const changes = [];

            if (name && name !== current.name) {
                changes.push(`name from "${current.name}" to "${name}"`);
            }
            if (category && category !== current.category) {
                changes.push(`category from "${current.category || 'none'}" to "${category}"`);
            }
            if (description !== undefined && nextDescription !== current.description) {
                changes.push(`description updated`);
            }
            if (status && status !== current.status) {
                changes.push(`status from "${current.status}" to "${status}"`);
            }

            let action = 'EQUIPMENT_UPDATED';
            let details = `Updated equipment ("${targetName}").`;

            if (is_archived === true && !current.is_archived) {
                action = 'EQUIPMENT_ARCHIVED';
                details = `Archived equipment targetName}").`;
            } else if (is_archived === false && Boolean(current.is_archived)) {
                action = 'EQUIPMENT_UNARCHIVED';
                details = `Restored archived equipment ("${targetName}").`;
            }

            if (action === 'EQUIPMENT_UPDATED') {
                details += changes.length ? ` — changed ${changes.join('; ')}.` : '.';
            } else if (changes.length) {
                details += ` Also changed ${changes.join('; ')}.`;
            }

            if (typeof logActivity === 'function') {
                await logActivity(
                    conn,
                    adminUserId,
                    'admin',
                    action,
                    'equipments',
                    Number(equipmentId),
                    details,
                    ip
                );
            }

            await conn.commit();
            return {
                success: true,
                message: 'Equipment updated successfully.',
            };
        } catch (err) {
            await conn.rollback();
            throw err;
        } finally {
            conn.release();
        }
    }
}

module.exports = new EquipmentService();