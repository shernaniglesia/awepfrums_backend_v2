const pool = require('../config/database');
const { logActivity } = require('../utils/logger');

class SubjectService {
    async getAllSubjects(filters = {}) {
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

        let query = 'SELECT * FROM subjects WHERE 1=1';
        const queryParams = [];

        if (!includeArchived) {
            query += ' AND is_archived = FALSE';
        }

        if (search) {
            query += ' AND (subject_code LIKE ? OR subject_description LIKE ?)';
            const q = `%${search}%`;
            queryParams.push(q, q);
        }

        const [allMatchingRows] = await pool.query(query, queryParams);
        const total = allMatchingRows.length;

        query += ' ORDER BY subject_code ASC LIMIT ? OFFSET ?';
        const [rows] = await pool.query(query, [...queryParams, limit, offset]);

        return { data: rows, total };
    }

    async createSubject(data, adminUserId, ip) {
        const { subject_code, subject_description } = data;
        const normalizedCode = subject_code.toUpperCase();
        const conn = await pool.getConnection();

        try {
            await conn.beginTransaction();

            const [existing] = await conn.query(
                'SELECT id, is_archived FROM subjects WHERE UPPER(subject_code) = UPPER(?)',
                [normalizedCode]
            );
            if (existing.length > 0) {
                throw new Error(
                    existing[0].is_archived
                        ? 'A subject with this code already exists in the archive. Unarchive it instead.'
                        : 'A subject with this code already exists.'
                );
            }

            const [result] = await conn.query(
                `INSERT INTO subjects (subject_code, subject_description, is_archived) 
         VALUES (?, ?, FALSE)`,
                [normalizedCode, subject_description]
            );

            if (typeof logActivity === 'function') {
                await logActivity(
                    conn,
                    adminUserId,
                    'admin',
                    'Create subject',
                    'subjects',
                    result.insertId,
                    `Created subject (${normalizedCode}: ${subject_description})`,
                    ip
                );
            }

            await conn.commit();
            return {
                success: true,
                message: 'Subject created successfully.',
                subjectId: result.insertId,
            };
        } catch (err) {
            await conn.rollback();
            throw err;
        } finally {
            conn.release();
        }
    }

    async updateSubject(subjectId, updateData, adminUserId, ip) {
        const { subject_code, subject_description, is_archived } = updateData;
        const conn = await pool.getConnection();

        try {
            await conn.beginTransaction();

            const [rows] = await conn.query('SELECT * FROM subjects WHERE id = ?', [subjectId]);
            if (rows.length === 0) {
                throw new Error('Subject not found.');
            }
            const current = rows[0];

            const nextCode = subject_code ? subject_code.toUpperCase() : current.subject_code;

            if (subject_code && nextCode.toUpperCase() !== current.subject_code.toUpperCase()) {
                const [dup] = await conn.query(
                    'SELECT id FROM subjects WHERE UPPER(subject_code) = UPPER(?) AND id != ?',
                    [nextCode, subjectId]
                );
                if (dup.length > 0) {
                    throw new Error('Another subject already uses this subject code.');
                }
            }

            const nextDescription =
                subject_description !== undefined ? subject_description : current.subject_description;
            const nextArchived =
                is_archived !== undefined ? Boolean(is_archived) : Boolean(current.is_archived);

            await conn.query(
                `UPDATE subjects 
             SET subject_code = ?, subject_description = ?, is_archived = ? 
             WHERE id = ?`,
                [nextCode, nextDescription, nextArchived, subjectId]
            );

            const changes = [];
            if (nextCode !== current.subject_code) {
                changes.push(`code from "${current.subject_code}" to "${nextCode}"`);
            }
            if (subject_description !== undefined && nextDescription !== current.subject_description) {
                changes.push(`description updated`);
            }

            let action = 'SUBJECT_UPDATED';
            let details = `Updated subject #${subjectId} (${nextCode})`;

            if (nextArchived && !current.is_archived) {
                action = 'SUBJECT_ARCHIVED';
                details = `Archived subject #${subjectId} (${nextCode}).`;
            } else if (!nextArchived && Boolean(current.is_archived)) {
                action = 'SUBJECT_UNARCHIVED';
                details = `Restored archived subject #${subjectId} (${nextCode}).`;
            }

            if (action === 'SUBJECT_UPDATED') {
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
                    'subjects',
                    Number(subjectId),
                    details,
                    ip
                );
            }

            await conn.commit();
            return {
                success: true,
                message: 'Subject updated successfully.',
            };
        } catch (err) {
            await conn.rollback();
            throw err;
        } finally {
            conn.release();
        }
    }
}

module.exports = new SubjectService();