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
                    'SEMESTER_CREATED',
                    'semesters',
                    result.insertId,
                    `Created semester (${semester_name}, ${school_year})`,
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

            // Prevent archiving a currently active semester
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

            const targetName = semester_name || current.semester_name;
            const targetSY = school_year || current.school_year;
            const changes = [];

            if (semester_name && semester_name !== current.semester_name) {
                changes.push(`name from "${current.semester_name}" to "${semester_name}"`);
            }
            if (school_year && school_year !== current.school_year) {
                changes.push(`school year from "${current.school_year}" to "${school_year}"`);
            }
            if (start_date && start_date !== current.start_date) {
                changes.push(`start date to ${start_date}`);
            }
            if (end_date && end_date !== current.end_date) {
                changes.push(`end date to ${end_date}`);
            }

            let action = 'SEMESTER_UPDATED';
            let details = `Updated semester #${semesterId} ("${targetName}", SY ${targetSY})`;

            if (nextIsActive && !current.is_active) {
                action = 'SEMESTER_ACTIVATED';
                details = `Set "${targetName}" (SY ${targetSY}) as the active semester.`;
            } else if (nextIsArchived && !current.is_archived) {
                action = 'SEMESTER_ARCHIVED';
                details = `Archived semester #${semesterId} ("${targetName}", SY ${targetSY}).`;
            } else if (!nextIsArchived && Boolean(current.is_archived)) {
                action = 'SEMESTER_UNARCHIVED';
                details = `Restored archived semester #${semesterId} ("${targetName}", SY ${targetSY}).`;
            }

            if (action === 'SEMESTER_UPDATED') {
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
                    'semesters',
                    Number(semesterId),
                    details,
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