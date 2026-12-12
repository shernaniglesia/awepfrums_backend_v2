const pool = require('../config/database');
const { logActivity } = require('../utils/logger');

class SubjectService {
    async getAllSubjects(includeArchived = false) {
        let query = 'SELECT * FROM subjects';
        if (!includeArchived || includeArchived === 'false') {
            query += ' WHERE is_archived = FALSE';
        }
        query += ' ORDER BY subject_code ASC';

        const [rows] = await pool.query(query);
        return rows;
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
                    'CREATE_SUBJECT',
                    'subjects',
                    result.insertId,
                    { subject_code: normalizedCode, subject_description },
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

            if (typeof logActivity === 'function') {
                await logActivity(
                    conn,
                    adminUserId,
                    'admin',
                    'UPDATE_SUBJECT',
                    'subjects',
                    subjectId,
                    updateData,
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