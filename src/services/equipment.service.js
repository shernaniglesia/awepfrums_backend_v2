const pool = require('../config/database');
const { logActivity } = require('../utils/logger');

class EquipmentService {
    async getAllEquipment(includeArchived = false) {
        let query = 'SELECT * FROM equipments';
        if (!includeArchived || includeArchived === 'false') {
            query += ' WHERE is_archived = FALSE';
        }
        query += ' ORDER BY name ASC';

        const [rows] = await pool.query(query);
        return rows;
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
                    'CREATE_EQUIPMENT',
                    'equipments',
                    result.insertId,
                    { name, category, status },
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

            if (typeof logActivity === 'function') {
                await logActivity(
                    conn,
                    adminUserId,
                    'admin',
                    'UPDATE_EQUIPMENT',
                    'equipments',
                    equipmentId,
                    updateData,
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