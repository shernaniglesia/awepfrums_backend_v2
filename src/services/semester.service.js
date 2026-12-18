const pool = require('../config/database');
const { logActivity } = require('../utils/logger');

class SemesterService {
    async getAllSemesters(filters = {}) {
        let includeArchived = false;
        let page = 1;
        let limit = 10;
        let search = '';
        let status = '';

        if (typeof filters === 'boolean' || typeof filters === 'string') {
            includeArchived = filters === true || filters === 'true';
        } else if (filters && typeof filters === 'object') {
            includeArchived = filters.includeArchived === true || filters.includeArchived === 'true';
            page = Math.max(1, parseInt(filters.page, 10) || 1);
            limit = Math.max(1, parseInt(filters.limit, 10) || 10);
            search = String(filters.search || '').trim();
            status = String(filters.status ?? '').trim();
        }

        const offset = (page - 1) * limit;

        let query = 'SELECT * FROM semesters WHERE 1=1';
        const queryParams = [];

        if (!includeArchived) {
            query += ' AND is_archived = FALSE';
        }

        if (search) {
            query += ' AND (semester_name LIKE ? OR school_year LIKE ?)';
            const q = `%${search}%`;
            queryParams.push(q, q);
        }

        if (status === '1' || status === '0') {
            query += ' AND is_active = ?';
            queryParams.push(Number(status));
        }

        const [allMatchingRows] = await pool.query(query, queryParams);
        const total = allMatchingRows.length;

        query += ' ORDER BY start_date DESC LIMIT ? OFFSET ?';
        const [rows] = await pool.query(query, [...queryParams, limit, offset]);

        return { data: rows, total };
    }

    async createSemester(data, adminUserId, ip) {
        const { semester_name, school_year, start_date, end_date, is_active } = data;
        const conn = await pool.getConnection();

        try {
            await conn.beginTransaction();

            if (is_active) {
                await conn.query('UPDATE semesters SET is_active = FALSE');
            }

            const [result] = await conn.query(
                `INSERT INTO semesters (semester_name, school_year, start_date, end_date, is_active, is_archived) 
         VALUES (?, ?, ?, ?, ?, FALSE)`,
                [semester_name, school_year, start_date, end_date, Boolean(is_active)]
            );

            if (typeof logActivity === 'function') {
                await logActivity(
                    conn,
                    adminUserId,
                    'admin',
                    'Create semester',
                    'semesters',
                    result.insertId,
                    { semester_name, school_year, is_active },
                    ip
                );
            }

            await conn.commit();
            return { success: true, message: 'Semester created successfully.', semesterId: result.insertId };
        } catch (err) {
            await conn.rollback();
            throw err;
        } finally {
            conn.release();
        }
    }

    async updateSemester(semesterId, updateData, adminUserId, ip) {
        const { semester_name, school_year, start_date, end_date, is_active, is_archived } = updateData;
        const conn = await pool.getConnection();

        try {
            await conn.beginTransaction();

            const [rows] = await conn.query('SELECT * FROM semesters WHERE id = ?', [semesterId]);
            if (rows.length === 0) throw new Error('Semester not found.');
            const current = rows[0];

            // Prevent archiving an currently active semester
            if (is_archived === true && current.is_active) {
                throw new Error('Cannot archive the currently active semester. Set another semester as active first.');
            }

            // If activating an archived semester, unarchive it automatically
            let nextIsArchived = is_archived !== undefined ? Boolean(is_archived) : Boolean(current.is_archived);
            if (is_active === true) {
                nextIsArchived = false;
                await conn.query('UPDATE semesters SET is_active = FALSE WHERE id != ?', [semesterId]);
            }

            // If archiving, ensure it is not marked active
            const nextIsActive = nextIsArchived
                ? false
                : (is_active !== undefined ? Boolean(is_active) : Boolean(current.is_active));

            await conn.query(
                `UPDATE semesters SET 
          semester_name = COALESCE(?, semester_name), 
          school_year = COALESCE(?, school_year), 
          start_date = COALESCE(?, start_date), 
          end_date = COALESCE(?, end_date), 
          is_active = ?, 
          is_archived = ? 
         WHERE id = ?`,
                [semester_name, school_year, start_date, end_date, nextIsActive, nextIsArchived, semesterId]
            );

            if (typeof logActivity === 'function') {
                await logActivity(
                    conn,
                    adminUserId,
                    'admin',
                    'Update semester',
                    'semesters',
                    semesterId,
                    updateData,
                    ip
                );
            }

            await conn.commit();
            return { success: true, message: 'Semester updated successfully.' };
        } catch (err) {
            await conn.rollback();
            throw err;
        } finally {
            conn.release();
        }
    }


    async getActiveSemester() {
        const [rows] = await pool.query(`SELECT * FROM semesters WHERE is_active = 1 AND is_archived = 0 LIMIT 1
    `);

        if (rows.length === 0) {
            throw new Error('No active semester found.');
        }

        return rows[0];
    }
}

module.exports = new SemesterService();