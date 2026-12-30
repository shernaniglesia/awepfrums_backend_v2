const pool = require('../config/database');
const { logActivity } = require('../utils/logger');

class YearSectionService {
    async getAllYearSections(filters = {}) {
        let includeArchived = false;
        let page = 1;
        let limit = 10;
        let search = '';

        if (typeof filters === 'boolean' || typeof filters === 'string') {
            includeArchived = filters === true || filters === 'true';
        } else if (filters && typeof filters === 'object') {
            includeArchived = filters.includeArchived === true || filters.includeArchived === 'true';
            page = Math.max(1, parseInt(filters.page, 10) || 1);
            limit = Math.max(1, parseInt(filters.limit, 10) || 10);
            search = String(filters.search || '').trim();
        }

        const offset = (page - 1) * limit;

        let query = 'SELECT * FROM year_sections WHERE 1=1';
        const queryParams = [];

        if (!includeArchived) {
            query += ' AND is_archived = FALSE';
        }

        if (search) {
            query += ' AND section_name LIKE ?';
            queryParams.push(`%${search}%`);
        }

        const [allMatchingRows] = await pool.query(query, queryParams);
        const total = allMatchingRows.length;

        query += ' ORDER BY section_name ASC LIMIT ? OFFSET ?';
        const [rows] = await pool.query(query, [...queryParams, limit, offset]);

        return { data: rows, total };
    }

    async createYearSection(data, adminUserId, ip) {
        const { section_name } = data;
        const conn = await pool.getConnection();

        try {
            await conn.beginTransaction();

            const [existing] = await conn.query(
                'SELECT id, is_archived FROM year_sections WHERE LOWER(section_name) = LOWER(?)',
                [section_name]
            );
            if (existing.length > 0) {
                throw new Error(
                    existing[0].is_archived
                        ? 'This year & section already exists in the archive. Unarchive it instead.'
                        : 'This year & section already exists.'
                );
            }

            const [result] = await conn.query(
                `INSERT INTO year_sections (section_name, is_archived) 
         VALUES (?, FALSE)`,
                [section_name]
            );


            if (typeof logActivity === 'function') {
                await logActivity(
                    conn,
                    adminUserId,
                    'admin',
                    'Create section',
                    'year_sections',
                    result.insertId,
                    `Created year and section (${section_name}).`,
                    ip
                );
            }

            await conn.commit();
            return {
                success: true,
                message: 'Year & section created successfully.',
                yearSectionId: result.insertId,
            };
        } catch (err) {
            await conn.rollback();
            throw err;
        } finally {
            conn.release();
        }
    }

    async updateYearSection(id, updateData, adminUserId, ip) {
        const { section_name, is_archived } = updateData;
        const conn = await pool.getConnection();

        try {
            await conn.beginTransaction();

            const [rows] = await conn.query('SELECT * FROM year_sections WHERE id = ?', [id]);
            if (rows.length === 0) {
                throw new Error('Year & section not found.');
            }
            const current = rows[0];

            const nextName = section_name !== undefined ? section_name : current.section_name;

            if (section_name && section_name.toLowerCase() !== current.section_name.toLowerCase()) {
                const [dup] = await conn.query(
                    'SELECT id FROM year_sections WHERE LOWER(section_name) = LOWER(?) AND id != ?',
                    [section_name, id]
                );
                if (dup.length > 0) {
                    throw new Error('Another year & section already uses this name.');
                }
            }

            const nextArchived =
                is_archived !== undefined ? Boolean(is_archived) : Boolean(current.is_archived);

            await conn.query(
                `UPDATE year_sections 
             SET section_name = ?, is_archived = ? 
             WHERE id = ?`,
                [nextName, nextArchived, id]
            );

            const changes = [];
            if (section_name !== undefined && nextName !== current.section_name) {
                changes.push(`name from "${current.section_name}" to "${nextName}"`);
            }

            let action = 'SECTION_UPDATED';
            let details = `Updated year & section #${id} ("${nextName}")`;

            if (nextArchived && !current.is_archived) {
                action = 'SECTION_ARCHIVED';
                details = `Archived year & section #${id} ("${nextName}").`;
            } else if (!nextArchived && Boolean(current.is_archived)) {
                action = 'SECTION_UNARCHIVED';
                details = `Restored archived year & section #${id} ("${nextName}").`;
            }

            if (action === 'SECTION_UPDATED') {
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
                    'year_sections',
                    Number(id),
                    details,
                    ip
                );
            }

            await conn.commit();
            return {
                success: true,
                message: 'Year & section updated successfully.',
            };
        } catch (err) {
            await conn.rollback();
            throw err;
        } finally {
            conn.release();
        }
    }
}

module.exports = new YearSectionService();