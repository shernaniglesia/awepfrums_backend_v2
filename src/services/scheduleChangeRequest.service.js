const pool = require('../config/database');
const { logActivity } = require('../utils/logger');
const notificationService = require('./notification.service');

class ScheduleChangeRequestService {
    formatDateManila(rawDate) {
        if (!rawDate) return '';
        if (typeof rawDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
            return rawDate;
        }
        return new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Manila',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
        }).format(new Date(rawDate));
    }

    getManilaNowDateTimeStr() {
        const parts = new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Manila',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: false,
        }).formatToParts(new Date());

        const getPart = (type) => parts.find((p) => p.type === type)?.value || '00';
        const hour = getPart('hour') === '24' ? '00' : getPart('hour');
        return `${getPart('year')}-${getPart('month')}-${getPart('day')} ${hour}:${getPart('minute')}:${getPart('second')}`;
    }

    formatDateTimeManila(rawDateTime) {
        if (!rawDateTime) return null;
        const parts = new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Manila',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            hour12: true,
        }).formatToParts(new Date(rawDateTime));

        const getPart = (type) => parts.find((p) => p.type === type)?.value || '';
        const datePart = `${getPart('year')}-${getPart('month')}-${getPart('day')}`;
        const period = String(getPart('dayPeriod') || '').toUpperCase();
        return `${datePart} ${getPart('hour')}:${getPart('minute')} ${period}`.trim();
    }

    isOccurrenceInPast(occurrence) {
        const dateStr = this.formatDateManila(occurrence.schedule_date);
        const timeStr = String(occurrence.start_time || '00:00:00').slice(0, 8).padEnd(8, ':00');
        const slotDateTime = `${dateStr} ${timeStr}`;
        const nowManila = this.getManilaNowDateTimeStr();
        return slotDateTime <= nowManila;
    }

    async fetchOccurrenceContext(conn, schedulePerDayId, lockRow = false) {
        const lockClause = lockRow ? ' FOR UPDATE' : '';
        const [rows] = await conn.query(
            `SELECT
                spd.id AS schedule_per_day_id,
                spd.schedule_id,
                spd.schedule_date,
                spd.day_of_week,
                s.semester_id,
                s.room_id,
                s.instructor_id,
                s.subject_id,
                s.section_id,
                s.start_time,
                s.end_time,
                s.delivery_mode,
                r.room_name,
                subj.subject_code,
                ys.section_name,
                CONCAT(u.first_name, ' ', u.last_name) AS instructor_name
             FROM schedule_per_day spd
             INNER JOIN schedules s ON spd.schedule_id = s.id
             INNER JOIN rooms r ON s.room_id = r.id
             INNER JOIN subjects subj ON s.subject_id = subj.id
             INNER JOIN year_sections ys ON s.section_id = ys.id
             INNER JOIN users u ON s.instructor_id = u.id
             WHERE spd.id = ?${lockClause}`,
            [Number(schedulePerDayId)]
        );
        return rows[0] || null;
    }

    async validateSubjectAndSection(conn, subjectId, sectionId) {
        const [subRows] = await conn.query(
            'SELECT id, subject_code FROM subjects WHERE id = ? AND is_archived = 0',
            [Number(subjectId)]
        );
        if (subRows.length === 0) {
            throw new Error('Selected subject does not exist or is archived.');
        }

        const [secRows] = await conn.query(
            'SELECT id, section_name FROM year_sections WHERE id = ? AND is_archived = 0',
            [Number(sectionId)]
        );
        if (secRows.length === 0) {
            throw new Error('Selected year & section does not exist or is archived.');
        }
    }

    async validateActiveInstructor(conn, instructorId) {
        const [userRows] = await conn.query(
            "SELECT id, first_name, last_name, status FROM users WHERE id = ? AND status = 'active'",
            [Number(instructorId)]
        );
        if (userRows.length === 0) {
            throw new Error('Target instructor does not exist or is not active.');
        }
        return userRows[0];
    }

    async hasInstructorSlotConflict(
        conn,
        { semesterId, scheduleDate, startTime, endTime, instructorId, excludeSchedulePerDayId = null }
    ) {
        let sql = `
            SELECT spd.id
            FROM schedule_per_day spd
            INNER JOIN schedules s ON spd.schedule_id = s.id
            WHERE s.semester_id = ?
              AND spd.schedule_date = ?
              AND s.instructor_id = ?
              AND s.start_time < ?
              AND s.end_time > ?
        `;
        const params = [semesterId, scheduleDate, instructorId, endTime, startTime];

        if (excludeSchedulePerDayId) {
            sql += ' AND spd.id != ?';
            params.push(Number(excludeSchedulePerDayId));
        }

        const [rows] = await conn.query(sql, params);
        return rows.length > 0;
    }

    /**
     * Ensures occurrence-specific assignment by isolating the specific `schedule_per_day`
     * row if `schedule_id` is shared with other dates, or updating it directly if standalone.
     */
    async assignOccurrenceToInstructor(
        conn,
        occurrence,
        { newInstructorId, newSubjectId, newSectionId, actorId, actorRole, ip }
    ) {
        const [siblings] = await conn.query(
            'SELECT COUNT(*) AS total FROM schedule_per_day WHERE schedule_id = ?',
            [occurrence.schedule_id]
        );
        const siblingCount = Number(siblings[0]?.total || 1);
        const dateStr = this.formatDateManila(occurrence.schedule_date);
        const startShort = String(occurrence.start_time || '').slice(0, 5);
        const endShort = String(occurrence.end_time || '').slice(0, 5);
        const instructorNum = Number(newInstructorId);
        const subjectNum = Number(newSubjectId);
        const sectionNum = Number(newSectionId);

        if (siblingCount <= 1) {
            await conn.query(
                `UPDATE schedules
             SET instructor_id = ?, subject_id = ?, section_id = ?
             WHERE id = ?`,
                [instructorNum, subjectNum, sectionNum, occurrence.schedule_id]
            );
            await logActivity(
                conn,
                actorId,
                actorRole,
                'SCHEDULE_OCCURRENCE_REASSIGNED',
                'schedules',
                occurrence.schedule_id,
                `Reassigned schedule #${occurrence.schedule_id} (occurrence #${occurrence.schedule_per_day_id} on ${dateStr}, ${startShort}–${endShort}) to instructor #${instructorNum}, subject #${subjectNum}, section #${sectionNum}.`,
                ip
            );
            return occurrence.schedule_id;
        }

        // Split this specific date/time occurrence into its own schedule record
        const [insRes] = await conn.query(
            `INSERT INTO schedules
            (semester_id, room_id, instructor_id, subject_id, section_id, start_time, end_time, delivery_mode)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                occurrence.semester_id,
                occurrence.room_id,
                instructorNum,
                subjectNum,
                sectionNum,
                occurrence.start_time,
                occurrence.end_time,
                occurrence.delivery_mode || 'synchronous',
            ]
        );

        await conn.query(
            'UPDATE schedule_per_day SET schedule_id = ? WHERE id = ?',
            [insRes.insertId, occurrence.schedule_per_day_id]
        );

        await logActivity(
            conn,
            actorId,
            actorRole,
            'SCHEDULE_OCCURRENCE_SPLIT_ASSIGNED',
            'schedule_per_day',
            occurrence.schedule_per_day_id,
            `Split occurrence #${occurrence.schedule_per_day_id} from schedule #${occurrence.schedule_id} into new schedule #${insRes.insertId} on ${dateStr} (${startShort}–${endShort}) for instructor #${instructorNum}, subject #${subjectNum}, section #${sectionNum}.`,
            ip
        );

        return insRes.insertId;
    }

    async autoRejectCompetingPendingRequests(conn, { approvedRequestId, affectedSpdIds, actorId, actorRole, ip }) {
        const cleanIds = [...new Set((affectedSpdIds || []).map(Number).filter((id) => id > 0))];
        if (cleanIds.length === 0) return [];

        const placeholders = cleanIds.map(() => '?').join(', ');
        const [competingRows] = await conn.query(
            `SELECT
                scr.id,
                scr.request_type,
                scr.source_instructor_id,
                scr.source_schedule_per_day_id,
                scr.target_schedule_per_day_id,
                src_spd.schedule_date AS source_date,
                src_r.room_name AS source_room_name
             FROM schedule_change_requests scr
             INNER JOIN schedule_per_day src_spd ON scr.source_schedule_per_day_id = src_spd.id
             INNER JOIN schedules src_s ON src_spd.schedule_id = src_s.id
             INNER JOIN rooms src_r ON src_s.room_id = src_r.id
             WHERE scr.status = 'pending'
               AND scr.id != ?
               AND (
                   scr.source_schedule_per_day_id IN (${placeholders})
                   OR scr.target_schedule_per_day_id IN (${placeholders})
               )
             FOR UPDATE`,
            [Number(approvedRequestId), ...cleanIds, ...cleanIds]
        );

        if (competingRows.length === 0) return [];

        const competingIds = competingRows.map((r) => Number(r.id));
        const rejectPlaceholders = competingIds.map(() => '?').join(', ');

        await conn.query(
            `UPDATE schedule_change_requests
             SET status = 'rejected', reviewed_by = ?, reviewed_at = NOW()
             WHERE id IN (${rejectPlaceholders})`,
            [Number(actorId), ...competingIds]
        );

        for (const row of competingRows) {
            const sourceDate = this.formatDateManila(row.source_date);
            const targetNote = row.target_schedule_per_day_id
                ? `, target occurrence #${row.target_schedule_per_day_id}`
                : '';

            await logActivity(
                conn,
                actorId,
                actorRole,
                'SCHEDULE_CHANGE_REQUEST_AUTO_REJECTED',
                'schedule_change_requests',
                Number(row.id),
                `Auto-rejected ${row.request_type} schedule change request #${row.id} (instructor #${row.source_instructor_id}, source occurrence #${row.source_schedule_per_day_id} in Room ${row.source_room_name} on ${sourceDate}${targetNote}) because competing request #${Number(approvedRequestId)} was approved.`,
                ip
            );
        }

        return competingRows;
    }

    async getMyRequests(userId) {
        const uid = Number(userId);
        const baseSelect = `
            SELECT
                scr.id,
                scr.request_type,
                scr.source_schedule_per_day_id,
                scr.source_instructor_id,
                scr.source_subject_id,
                scr.source_section_id,
                scr.target_schedule_per_day_id,
                scr.target_instructor_id,
                scr.target_subject_id,
                scr.target_section_id,
                scr.status,
                scr.reviewed_by,
                scr.reviewed_at,
                scr.created_at,
                scr.updated_at,
                src_spd.schedule_date AS source_date,
                src_s.start_time AS source_start_time,
                src_s.end_time AS source_end_time,
                src_r.room_name AS source_room_name,
                src_subj.subject_code AS source_subject_code,
                src_ys.section_name AS source_section_name,
                CONCAT(src_u.first_name, ' ', src_u.last_name) AS source_instructor_name,
                tgt_spd.schedule_date AS target_date,
                tgt_s.start_time AS target_start_time,
                tgt_s.end_time AS target_end_time,
                tgt_r.room_name AS target_room_name,
                tgt_subj.subject_code AS target_subject_code,
                tgt_ys.section_name AS target_section_name,
                CONCAT(COALESCE(tgt_u.first_name, ''), ' ', COALESCE(tgt_u.last_name, '')) AS target_instructor_name,
                NULLIF(TRIM(CONCAT(COALESCE(rev_u.first_name, ''), ' ', COALESCE(rev_u.last_name, ''))), '') AS reviewed_by_name
            FROM schedule_change_requests scr
            INNER JOIN schedule_per_day src_spd ON scr.source_schedule_per_day_id = src_spd.id
            INNER JOIN schedules src_s ON src_spd.schedule_id = src_s.id
            INNER JOIN rooms src_r ON src_s.room_id = src_r.id
            INNER JOIN subjects src_subj ON scr.source_subject_id = src_subj.id
            INNER JOIN year_sections src_ys ON scr.source_section_id = src_ys.id
            INNER JOIN users src_u ON scr.source_instructor_id = src_u.id
            LEFT JOIN schedule_per_day tgt_spd ON scr.target_schedule_per_day_id = tgt_spd.id
            LEFT JOIN schedules tgt_s ON tgt_spd.schedule_id = tgt_s.id
            LEFT JOIN rooms tgt_r ON tgt_s.room_id = tgt_r.id
            LEFT JOIN subjects tgt_subj ON COALESCE(scr.target_subject_id, tgt_s.subject_id) = tgt_subj.id
            LEFT JOIN year_sections tgt_ys ON COALESCE(scr.target_section_id, tgt_s.section_id) = tgt_ys.id
            LEFT JOIN users tgt_u ON COALESCE(scr.target_instructor_id, tgt_s.instructor_id) = tgt_u.id
            LEFT JOIN users rev_u ON scr.reviewed_by = rev_u.id
        `;

        const [sentPendingRows] = await pool.query(
            `${baseSelect} WHERE scr.status = 'pending' AND scr.source_instructor_id = ? ORDER BY scr.created_at DESC, scr.id DESC`,
            [uid]
        );

        const [incomingPendingRows] = await pool.query(
            `${baseSelect} WHERE scr.status = 'pending' AND scr.target_instructor_id = ? ORDER BY scr.created_at DESC, scr.id DESC`,
            [uid]
        );

        const [historyRows] = await pool.query(
            `${baseSelect}
             WHERE scr.status != 'pending'
               AND (scr.source_instructor_id = ? OR scr.target_instructor_id = ?)
             ORDER BY COALESCE(scr.reviewed_at, scr.updated_at, scr.created_at) DESC, scr.id DESC
             LIMIT 100`,
            [uid, uid]
        );

        const normalize = (rows) =>
            rows.map((row) => ({
                ...row,
                source_date: this.formatDateManila(row.source_date),
                target_date: row.target_date ? this.formatDateManila(row.target_date) : null,
                target_instructor_name: (row.target_instructor_name || '').trim() || null,
                reviewed_at_manila: row.reviewed_at ? this.formatDateTimeManila(row.reviewed_at) : null,
                created_at_manila: row.created_at ? this.formatDateTimeManila(row.created_at) : null,
            }));

        return {
            sent: normalize(sentPendingRows),
            incoming: normalize(incomingPendingRows),
            history: normalize(historyRows),
        };
    }

    async createRequest(data, actor, ip) {
        const actorId = Number(actor.userId);
        const actorRole = actor.role || 'instructor';
        const {
            request_type,
            source_schedule_per_day_id,
            target_schedule_per_day_id = null,
            target_instructor_id = null,
            target_subject_id = null,
            target_section_id = null,
        } = data;

        const conn = await pool.getConnection();
        try {
            await conn.beginTransaction();

            const sourceOcc = await this.fetchOccurrenceContext(conn, source_schedule_per_day_id, true);
            if (!sourceOcc) {
                throw new Error('Source schedule occurrence was not found.');
            }

            if (this.isOccurrenceInPast(sourceOcc)) {
                throw new Error('Cannot create a schedule change request for a slot that has already passed.');
            }

            const sourceDateStr = this.formatDateManila(sourceOcc.schedule_date);
            let resolvedTargetInstructorId = target_instructor_id ? Number(target_instructor_id) : null;
            let resolvedTargetSubjectId = target_subject_id ? Number(target_subject_id) : null;
            let resolvedTargetSectionId = target_section_id ? Number(target_section_id) : null;
            let targetOcc = null;

            if (request_type === 'request') {
                if (Number(sourceOcc.instructor_id) === actorId) {
                    throw new Error('You cannot send a get-schedule request for your own schedule slot.');
                }
                resolvedTargetInstructorId = Number(sourceOcc.instructor_id);
                await this.validateSubjectAndSection(conn, resolvedTargetSubjectId, resolvedTargetSectionId);
            } else if (request_type === 'give') {
                if (Number(sourceOcc.instructor_id) !== actorId) {
                    throw new Error('You can only give a schedule slot that you own.');
                }
                if (!resolvedTargetInstructorId || resolvedTargetInstructorId === actorId) {
                    throw new Error('Please choose another active instructor to receive this schedule.');
                }
                await this.validateActiveInstructor(conn, resolvedTargetInstructorId);
            } else if (request_type === 'swap') {
                if (Number(sourceOcc.instructor_id) !== actorId) {
                    throw new Error('You can only swap a schedule slot that you own.');
                }
                targetOcc = await this.fetchOccurrenceContext(conn, target_schedule_per_day_id, true);
                if (!targetOcc) {
                    throw new Error('Target schedule occurrence for swap was not found.');
                }
                if (this.isOccurrenceInPast(targetOcc)) {
                    throw new Error('Cannot swap with a target schedule slot that has already passed.');
                }
                if (Number(targetOcc.instructor_id) === actorId) {
                    throw new Error('You cannot swap your schedule slot with your own slot.');
                }
                resolvedTargetInstructorId = Number(targetOcc.instructor_id);
                resolvedTargetSubjectId = Number(targetOcc.subject_id);
                resolvedTargetSectionId = Number(targetOcc.section_id);
            }

            const [existingPending] = await conn.query(
                `SELECT id
                 FROM schedule_change_requests
                 WHERE request_type = ?
                   AND source_schedule_per_day_id = ?
                   AND source_instructor_id = ?
                   AND status = 'pending'`,
                [request_type, Number(source_schedule_per_day_id), actorId]
            );
            if (existingPending.length > 0) {
                throw new Error('You already have a pending request for this schedule slot.');
            }

            const [insRes] = await conn.query(
                `INSERT INTO schedule_change_requests
                    (request_type, source_schedule_per_day_id, source_instructor_id, source_subject_id, source_section_id,
                     target_schedule_per_day_id, target_instructor_id, target_subject_id, target_section_id, status)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
                [
                    request_type,
                    Number(source_schedule_per_day_id),
                    actorId,
                    Number(sourceOcc.subject_id),
                    Number(sourceOcc.section_id),
                    targetOcc ? Number(targetOcc.schedule_per_day_id) : null,
                    resolvedTargetInstructorId,
                    resolvedTargetSubjectId,
                    resolvedTargetSectionId,
                ]
            );

            const startShort = String(sourceOcc.start_time || '').slice(0, 5);
            const endShort = String(sourceOcc.end_time || '').slice(0, 5);

            let targetSummary = '';
            if (request_type === 'swap' && targetOcc) {
                const targetDateStr = this.formatDateManila(targetOcc.schedule_date);
                const targetStartShort = String(targetOcc.start_time || '').slice(0, 5);
                const targetEndShort = String(targetOcc.end_time || '').slice(0, 5);
                targetSummary = ` with occurrence #${targetOcc.schedule_per_day_id} in Room ${targetOcc.room_name} on ${targetDateStr} (${targetStartShort}–${targetEndShort}, instructor #${resolvedTargetInstructorId})`;
            } else if (request_type === 'give') {
                targetSummary = ` to instructor #${resolvedTargetInstructorId}`;
            } else if (request_type === 'request') {
                targetSummary = ` from instructor #${resolvedTargetInstructorId} (subject #${resolvedTargetSubjectId}, section #${resolvedTargetSectionId})`;
            }

            await logActivity(
                conn,
                actorId,
                actorRole,
                'SCHEDULE_CHANGE_REQUEST_CREATED',
                'schedule_change_requests',
                insRes.insertId,
                `Created ${request_type} schedule change request #${insRes.insertId} for occurrence #${Number(source_schedule_per_day_id)} in Room ${sourceOcc.room_name} on ${sourceDateStr} (${startShort}–${endShort})${targetSummary}.`,
                ip
            );

            await conn.commit();

            if (resolvedTargetInstructorId) {
                const actionWord =
                    request_type === 'request'
                        ? 'requested your schedule slot'
                        : request_type === 'give'
                            ? 'offered to give you a schedule slot'
                            : 'requested to swap schedule slots with you';

                await notificationService.createNotification(null, {
                    userId: resolvedTargetInstructorId,
                    title: `Schedule ${request_type.toUpperCase()} Request`,
                    message: `An instructor ${actionWord} in ${sourceOcc.room_name} on ${sourceDateStr} (${String(sourceOcc.start_time).slice(0, 5)} - ${String(sourceOcc.end_time).slice(0, 5)}).`,
                    type: `schedule_${request_type}_pending`,
                });
            }

            return {
                success: true,
                message: 'Schedule change request submitted.',
                requestId: insRes.insertId,
            };
        } catch (err) {
            await conn.rollback();
            throw err;
        } finally {
            conn.release();
        }
    }

    async reviewRequest(requestId, reviewData, actor, ip) {
        const actorId = Number(actor.userId);
        const actorRole = actor.role || 'instructor';
        const { status, target_subject_id = null, target_section_id = null } = reviewData;

        const conn = await pool.getConnection();
        try {
            await conn.beginTransaction();

            const [reqRows] = await conn.query(
                'SELECT * FROM schedule_change_requests WHERE id = ? FOR UPDATE',
                [Number(requestId)]
            );
            if (reqRows.length === 0) {
                throw new Error('Schedule change request not found.');
            }
            const reqRecord = reqRows[0];

            if (reqRecord.status !== 'pending') {
                throw new Error(`Cannot review a request that is already ${reqRecord.status}.`);
            }

            if (Number(reqRecord.target_instructor_id) !== actorId && actorRole !== 'admin') {
                throw new Error('You are not authorized to review this schedule change request.');
            }

            const sourceOcc = await this.fetchOccurrenceContext(
                conn,
                reqRecord.source_schedule_per_day_id,
                true
            );
            if (!sourceOcc) {
                throw new Error('Source schedule occurrence no longer exists.');
            }

            let autoRejectedList = [];

            if (status === 'approved') {
                if (this.isOccurrenceInPast(sourceOcc)) {
                    throw new Error('Cannot approve this request because the schedule slot date and time have already passed.');
                }

                const sourceDateStr = this.formatDateManila(sourceOcc.schedule_date);
                const affectedSpdIds = [Number(sourceOcc.schedule_per_day_id)];

                if (reqRecord.request_type === 'request') {
                    const conflict = await this.hasInstructorSlotConflict(conn, {
                        semesterId: sourceOcc.semester_id,
                        scheduleDate: sourceDateStr,
                        startTime: sourceOcc.start_time,
                        endTime: sourceOcc.end_time,
                        instructorId: reqRecord.source_instructor_id,
                        excludeSchedulePerDayId: sourceOcc.schedule_per_day_id,
                    });
                    if (conflict) {
                        throw new Error('Conflict: The requesting instructor already has a class at this date and time.');
                    }

                    await this.assignOccurrenceToInstructor(conn, sourceOcc, {
                        newInstructorId: reqRecord.source_instructor_id,
                        newSubjectId: reqRecord.target_subject_id || sourceOcc.subject_id,
                        newSectionId: reqRecord.target_section_id || sourceOcc.section_id,
                        actorId,
                        actorRole,
                        ip,
                    });
                } else if (reqRecord.request_type === 'give') {
                    const chosenSubjectId = target_subject_id || reqRecord.target_subject_id;
                    const chosenSectionId = target_section_id || reqRecord.target_section_id;
                    if (!chosenSubjectId || !chosenSectionId) {
                        throw new Error('Please select your subject and section to approve this given schedule.');
                    }

                    await this.validateSubjectAndSection(conn, chosenSubjectId, chosenSectionId);

                    const conflict = await this.hasInstructorSlotConflict(conn, {
                        semesterId: sourceOcc.semester_id,
                        scheduleDate: sourceDateStr,
                        startTime: sourceOcc.start_time,
                        endTime: sourceOcc.end_time,
                        instructorId: reqRecord.target_instructor_id,
                        excludeSchedulePerDayId: sourceOcc.schedule_per_day_id,
                    });
                    if (conflict) {
                        throw new Error('Conflict: You already have a class scheduled at this date and time.');
                    }

                    await conn.query(
                        'UPDATE schedule_change_requests SET target_subject_id = ?, target_section_id = ? WHERE id = ?',
                        [Number(chosenSubjectId), Number(chosenSectionId), Number(requestId)]
                    );

                    await this.assignOccurrenceToInstructor(conn, sourceOcc, {
                        newInstructorId: reqRecord.target_instructor_id,
                        newSubjectId: chosenSubjectId,
                        newSectionId: chosenSectionId,
                        actorId,
                        actorRole,
                        ip,
                    });
                } else if (reqRecord.request_type === 'swap') {
                    const targetOcc = await this.fetchOccurrenceContext(
                        conn,
                        reqRecord.target_schedule_per_day_id,
                        true
                    );
                    if (!targetOcc) {
                        throw new Error('Target schedule occurrence for swap no longer exists.');
                    }

                    if (this.isOccurrenceInPast(targetOcc)) {
                        throw new Error('Cannot approve this swap because the target schedule slot date and time have already passed.');
                    }

                    const targetDateStr = this.formatDateManila(targetOcc.schedule_date);
                    affectedSpdIds.push(Number(targetOcc.schedule_per_day_id));

                    const sourceConflict = await this.hasInstructorSlotConflict(conn, {
                        semesterId: targetOcc.semester_id,
                        scheduleDate: targetDateStr,
                        startTime: targetOcc.start_time,
                        endTime: targetOcc.end_time,
                        instructorId: reqRecord.source_instructor_id,
                        excludeSchedulePerDayId: targetOcc.schedule_per_day_id,
                    });
                    if (sourceConflict) {
                        throw new Error('Conflict: Requesting instructor has an overlapping class during target slot.');
                    }

                    const targetConflict = await this.hasInstructorSlotConflict(conn, {
                        semesterId: sourceOcc.semester_id,
                        scheduleDate: sourceDateStr,
                        startTime: sourceOcc.start_time,
                        endTime: sourceOcc.end_time,
                        instructorId: reqRecord.target_instructor_id,
                        excludeSchedulePerDayId: sourceOcc.schedule_per_day_id,
                    });
                    if (targetConflict) {
                        throw new Error('Conflict: Target instructor has an overlapping class during source slot.');
                    }

                    await this.assignOccurrenceToInstructor(conn, sourceOcc, {
                        newInstructorId: reqRecord.target_instructor_id,
                        newSubjectId: sourceOcc.subject_id,
                        newSectionId: sourceOcc.section_id,
                        actorId,
                        actorRole,
                        ip,
                    });

                    await this.assignOccurrenceToInstructor(conn, targetOcc, {
                        newInstructorId: reqRecord.source_instructor_id,
                        newSubjectId: targetOcc.subject_id,
                        newSectionId: targetOcc.section_id,
                        actorId,
                        actorRole,
                        ip,
                    });
                }

                autoRejectedList = await this.autoRejectCompetingPendingRequests(conn, {
                    approvedRequestId: Number(requestId),
                    affectedSpdIds,
                    actorId,
                    actorRole,
                    ip,
                });
            }

            await conn.query(
                `UPDATE schedule_change_requests
                 SET status = ?, reviewed_by = ?, reviewed_at = NOW()
                 WHERE id = ?`,
                [status, actorId, Number(requestId)]
            );

            const action =
                status === 'approved'
                    ? 'SCHEDULE_CHANGE_REQUEST_APPROVED'
                    : 'SCHEDULE_CHANGE_REQUEST_REJECTED';
            const verb = status === 'approved' ? 'Approved' : 'Declined';
            const sourceDateStr = this.formatDateManila(sourceOcc.schedule_date);
            const startShort = String(sourceOcc.start_time || '').slice(0, 5);
            const endShort = String(sourceOcc.end_time || '').slice(0, 5);
            const autoRejectNote =
                status === 'approved' && autoRejectedList.length > 0
                    ? ` (auto-rejected ${autoRejectedList.length} competing pending request(s))`
                    : '';

            await logActivity(
                conn,
                actorId,
                actorRole,
                action,
                'schedule_change_requests',
                Number(requestId),
                `${verb} ${reqRecord.request_type} schedule change request #${Number(requestId)} for occurrence #${sourceOcc.schedule_per_day_id} in Room ${sourceOcc.room_name} on ${sourceDateStr} (${startShort}–${endShort})${autoRejectNote}.`,
                ip
            );

            await conn.commit();

            await notificationService.createNotification(null, {
                userId: reqRecord.source_instructor_id,
                title: `Schedule ${String(reqRecord.request_type).toUpperCase()} Request ${status === 'approved' ? 'Approved' : 'Declined'}`,
                message: `Your ${reqRecord.request_type} request for ${sourceOcc.room_name} on ${this.formatDateManila(sourceOcc.schedule_date)} was ${status}.`,
                type: `schedule_change_${status}`,
            });

            for (const rejectedReq of autoRejectedList) {
                await notificationService.createNotification(null, {
                    userId: rejectedReq.source_instructor_id,
                    title: `Schedule ${String(rejectedReq.request_type).toUpperCase()} Request Closed`,
                    message: `Your ${rejectedReq.request_type} request for ${rejectedReq.source_room_name} on ${this.formatDateManila(rejectedReq.source_date)} was automatically declined because another change on that slot was approved.`,
                    type: 'schedule_change_rejected',
                });
            }

            return {
                success: true,
                message: status === 'approved' ? 'Schedule change request approved.' : 'Schedule change request declined.',
                autoRejectedCount: autoRejectedList.length,
            };
        } catch (err) {
            await conn.rollback();
            throw err;
        } finally {
            conn.release();
        }
    }

    async cancelRequest(requestId, actor, ip) {
        const actorId = Number(actor.userId);
        const actorRole = actor.role || 'instructor';

        const conn = await pool.getConnection();
        try {
            await conn.beginTransaction();

            const [rows] = await conn.query(
                'SELECT * FROM schedule_change_requests WHERE id = ? FOR UPDATE',
                [Number(requestId)]
            );
            if (rows.length === 0) {
                throw new Error('Schedule change request not found.');
            }
            const current = rows[0];

            if (Number(current.source_instructor_id) !== actorId) {
                throw new Error('You can only cancel requests that you sent.');
            }

            if (current.status !== 'pending') {
                throw new Error(`Cannot cancel a request with status "${current.status}". Only pending requests can be cancelled.`);
            }

            await conn.query(
                "UPDATE schedule_change_requests SET status = 'cancelled' WHERE id = ?",
                [Number(requestId)]
            );

            const targetNote = current.target_schedule_per_day_id
                ? `, target occurrence #${current.target_schedule_per_day_id}`
                : current.target_instructor_id
                    ? `, target instructor #${current.target_instructor_id}`
                    : '';

            await logActivity(
                conn,
                actorId,
                actorRole,
                'SCHEDULE_CHANGE_REQUEST_CANCELLED',
                'schedule_change_requests',
                Number(requestId),
                `Cancelled pending ${current.request_type} schedule change request #${Number(requestId)} (source occurrence #${current.source_schedule_per_day_id}${targetNote}).`,
                ip
            );

            await conn.commit();

            return {
                success: true,
                message: 'Schedule change request cancelled.',
            };
        } catch (err) {
            await conn.rollback();
            throw err;
        } finally {
            conn.release();
        }
    }
}

module.exports = new ScheduleChangeRequestService();