const pool = require('../config/database');
const { logActivity } = require('../utils/logger');
const notificationService = require('./notification.service');
const ScheduleService = require('./schedule.service');

class RoomReservationService {
    normalizeTime(timeStr) {
        const str = String(timeStr).trim();
        return /^\d{2}:\d{2}$/.test(str) ? `${str}:00` : str;
    }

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

    async checkSlotConflict(
        conn,
        { semesterId, roomId, instructorId, sectionId, reservationDate, startTime, endTime, excludeReservationId = null }
    ) {
        // 1. Check overlapping pending/approved room reservations (room, instructor, or section)
        let resSql = `
      SELECT id, room_id, instructor_id, section_id
      FROM room_reservations
      WHERE semester_id = ?
        AND reservation_date = ?
        AND status IN ('pending', 'approved')
        AND start_time < ?
        AND end_time > ?
        AND (room_id = ? OR instructor_id = ? OR section_id = ?)
    `;
        const resParams = [
            semesterId,
            reservationDate,
            endTime,
            startTime,
            roomId,
            instructorId,
            sectionId,
        ];

        if (excludeReservationId) {
            resSql += ' AND id != ?';
            resParams.push(excludeReservationId);
        }

        const [resRows] = await conn.query(resSql, resParams);
        if (resRows.length > 0) {
            const hit = resRows[0];
            if (Number(hit.room_id) === Number(roomId)) {
                throw new Error('This room already has a pending or approved reservation during this time slot.');
            }
            if (Number(hit.instructor_id) === Number(instructorId)) {
                throw new Error('You already have another pending or approved reservation during this time slot.');
            }
            throw new Error('This year & section already has a reservation during this time slot.');
        }

        // 2. Check overlapping class schedules in `schedules` + `schedule_per_day`
        const [schedRows] = await conn.query(
            `SELECT s.id, s.room_id, s.instructor_id, s.section_id
       FROM schedule_per_day spd
       JOIN schedules s ON spd.schedule_id = s.id
       WHERE s.semester_id = ?
         AND spd.schedule_date = ?
         AND s.start_time < ?
         AND s.end_time > ?
         AND (s.room_id = ? OR s.instructor_id = ? OR s.section_id = ?)`,
            [semesterId, reservationDate, endTime, startTime, roomId, instructorId, sectionId]
        );

        if (schedRows.length > 0) {
            const hit = schedRows[0];
            if (Number(hit.room_id) === Number(roomId)) {
                throw new Error('This room is occupied by an existing class schedule during this time slot.');
            }
            if (Number(hit.instructor_id) === Number(instructorId)) {
                throw new Error('You have an existing class schedule during this time slot.');
            }
            throw new Error('This year & section has a class schedule during this time slot.');
        }
    }

    async getAllReservations(filters = {}) {
        const { search = '', status = '', date = '', room_id = '', instructor_id = '' } = filters;

        let sql = `
      SELECT
        rr.id,
        rr.semester_id,
        rr.instructor_id,
        rr.room_id,
        rr.subject_id,
        rr.section_id,
        rr.reservation_date,
        rr.start_time,
        rr.end_time,
        rr.status,
        rr.reviewed_by,
        rr.reviewed_at,
        rr.created_at,
        sem.semester_name,
        sem.school_year,
        r.room_name,
        subj.subject_code,
        subj.subject_description,
        ys.section_name,
        CONCAT(u.first_name, ' ', u.last_name) AS instructor_name,
        u.email AS instructor_email,
        CONCAT(COALESCE(rev.first_name, ''), ' ', COALESCE(rev.last_name, '')) AS reviewed_by_name
      FROM room_reservations rr
      INNER JOIN semesters sem ON rr.semester_id = sem.id
      INNER JOIN rooms r ON rr.room_id = r.id
      INNER JOIN subjects subj ON rr.subject_id = subj.id
      INNER JOIN year_sections ys ON rr.section_id = ys.id
      INNER JOIN users u ON rr.instructor_id = u.id
      LEFT JOIN users rev ON rr.reviewed_by = rev.id
      WHERE 1=1
    `;
        const params = [];

        if (search && String(search).trim()) {
            const q = `%${String(search).trim()}%`;
            sql += `
        AND (
          r.room_name LIKE ?
          OR subj.subject_code LIKE ?
          OR subj.subject_description LIKE ?
          OR ys.section_name LIKE ?
          OR u.email LIKE ?
          OR CONCAT(u.first_name, ' ', u.last_name) LIKE ?
        )
      `;
            params.push(q, q, q, q, q, q);
        }

        if (status && String(status).trim()) {
            sql += ' AND rr.status = ?';
            params.push(String(status).trim());
        }

        if (date && String(date).trim()) {
            sql += ' AND rr.reservation_date = ?';
            params.push(String(date).trim());
        }

        if (room_id && String(room_id).trim()) {
            sql += ' AND rr.room_id = ?';
            params.push(Number(room_id));
        }

        if (instructor_id && String(instructor_id).trim()) {
            sql += ' AND rr.instructor_id = ?';
            params.push(Number(instructor_id));
        }

        sql += ' ORDER BY rr.reservation_date DESC, rr.start_time DESC, rr.id DESC';

        const [rows] = await pool.query(sql, params);
        return rows.map((row) => ({
            ...row,
            reservation_date: this.formatDateManila(row.reservation_date),
        }));
    }

    async createReservation(data, actor, ip) {
        if (actor.role !== 'instructor') {
            throw new Error('Only instructors can create room reservations.');
        }

        const instructorId = Number(actor.userId);
        const {
            semester_id,
            room_id,
            subject_id,
            section_id,
            reservation_date,
            start_time,
            end_time,
        } = data;

        const normStart = this.normalizeTime(start_time);
        const normEnd = this.normalizeTime(end_time);

        const conn = await pool.getConnection();
        try {
            await conn.beginTransaction();

            // Resolve active semester if semester_id is omitted
            let semester;
            if (semester_id) {
                const [semRows] = await conn.query(
                    'SELECT * FROM semesters WHERE id = ? AND is_archived = 0',
                    [semester_id]
                );
                semester = semRows[0];
            } else {
                const [semRows] = await conn.query(
                    'SELECT * FROM semesters WHERE is_active = 1 AND is_archived = 0 LIMIT 1'
                );
                semester = semRows[0];
            }

            if (!semester) {
                throw new Error('No active semester found.');
            }
            if (!semester.is_active) {
                throw new Error('Reservations can only be made under an active semester.');
            }

            const semStart = this.formatDateManila(semester.start_date);
            const semEnd = this.formatDateManila(semester.end_date);
            if (reservation_date < semStart || reservation_date > semEnd) {
                throw new Error(`Reservation date must fall within the active semester (${semStart} to ${semEnd}).`);
            }

            const [rooms] = await conn.query(
                'SELECT id, room_name, status, is_archived FROM rooms WHERE id = ?',
                [room_id]
            );
            if (rooms.length === 0 || rooms[0].is_archived) {
                throw new Error('Selected room is not available or has been archived.');
            }
            if (rooms[0].status !== 'available') {
                throw new Error(`Room "${rooms[0].room_name}" is currently ${rooms[0].status}.`);
            }

            const [subjects] = await conn.query(
                'SELECT id, subject_code FROM subjects WHERE id = ? AND is_archived = 0',
                [subject_id]
            );
            if (subjects.length === 0) {
                throw new Error('Selected subject is invalid or archived.');
            }

            const [sections] = await conn.query(
                'SELECT id, section_name FROM year_sections WHERE id = ? AND is_archived = 0',
                [section_id]
            );
            if (sections.length === 0) {
                throw new Error('Selected year & section is invalid or archived.');
            }

            await this.checkSlotConflict(conn, {
                semesterId: semester.id,
                roomId: room_id,
                instructorId,
                sectionId: section_id,
                reservationDate: reservation_date,
                startTime: normStart,
                endTime: normEnd,
            });

            const [result] = await conn.query(
                `INSERT INTO room_reservations
          (semester_id, instructor_id, room_id, subject_id, section_id, reservation_date, start_time, end_time, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
                [
                    semester.id,
                    instructorId,
                    room_id,
                    subject_id,
                    section_id,
                    reservation_date,
                    normStart,
                    normEnd,
                ]
            );

            await logActivity(
                conn,
                instructorId,
                'instructor',
                'CREATE_ROOM_RESERVATION',
                'room_reservations',
                result.insertId,
                {
                    semester_id: semester.id,
                    room_id,
                    subject_id,
                    section_id,
                    reservation_date,
                    start_time: normStart,
                    end_time: normEnd,
                    status: 'pending',
                },
                ip
            );

            // Notify all active admins of the new pending room reservation
            const [admins] = await conn.query(
                `SELECT u.id
         FROM users u
         JOIN user_roles ur ON u.id = ur.user_id
         JOIN roles r ON ur.role_id = r.id
         WHERE r.name = 'admin' AND u.status = 'active'`
            );

            await conn.commit();

            for (const admin of admins) {
                await notificationService.createNotification(null, {
                    userId: admin.id,
                    title: 'New Room Reservation Request',
                    message: `Room ${rooms[0].room_name} requested for ${subjects[0].subject_code} (${sections[0].section_name}) on ${reservation_date} (${normStart.slice(0, 5)} - ${normEnd.slice(0, 5)}).`,
                    type: 'reservation_pending',
                });
            }

            return {
                success: true,
                message: 'Room reservation submitted and is pending admin approval.',
                reservationId: result.insertId,
            };
        } catch (err) {
            await conn.rollback();
            throw err;
        } finally {
            conn.release();
        }
    }

    // async reviewReservation(reservationId, reviewData, adminUserId, ip) {
    //     const { status } = reviewData; // 'approved' | 'rejected'
    //     const conn = await pool.getConnection();

    //     try {
    //         await conn.beginTransaction();

    //         const [rows] = await conn.query(
    //             `SELECT rr.*, r.room_name, subj.subject_code, ys.section_name
    //      FROM room_reservations rr
    //      JOIN rooms r ON rr.room_id = r.id
    //      JOIN subjects subj ON rr.subject_id = subj.id
    //      JOIN year_sections ys ON rr.section_id = ys.id
    //      WHERE rr.id = ? FOR UPDATE`,
    //             [Number(reservationId)]
    //         );
    //         if (rows.length === 0) {
    //             throw new Error('Room reservation not found.');
    //         }
    //         const current = rows[0];

    //         if (current.status !== 'pending') {
    //             throw new Error(`Cannot ${status} a reservation that is already ${current.status}.`);
    //         }

    //         const dateStr = this.formatDateManila(current.reservation_date);

    //         if (status === 'approved') {
    //             await this.checkSlotConflict(conn, {
    //                 semesterId: current.semester_id,
    //                 roomId: current.room_id,
    //                 instructorId: current.instructor_id,
    //                 sectionId: current.section_id,
    //                 reservationDate: dateStr,
    //                 startTime: current.start_time,
    //                 endTime: current.end_time,
    //                 excludeReservationId: current.id,
    //             });
    //         }

    //         await conn.query(
    //             `UPDATE room_reservations
    //      SET status = ?, reviewed_by = ?, reviewed_at = NOW()
    //      WHERE id = ?`,
    //             [status, Number(adminUserId), Number(reservationId)]
    //         );

    //         await logActivity(
    //             conn,
    //             adminUserId,
    //             'admin',
    //             `ROOM_RESERVATION_${status.toUpperCase()}`,
    //             'room_reservations',
    //             Number(reservationId),
    //             { previousStatus: current.status, newStatus: status },
    //             ip
    //         );

    //         await conn.commit();

    //         await notificationService.createNotification(null, {
    //             userId: current.instructor_id,
    //             title: `Room Reservation ${status === 'approved' ? 'Approved' : 'Rejected'}`,
    //             message: `Your reservation for ${current.room_name} (${current.subject_code} - ${current.section_name}) on ${dateStr} (${String(current.start_time).slice(0, 5)} - ${String(current.end_time).slice(0, 5)}) was ${status}.`,
    //             type: status === 'approved' ? 'reservation_approved' : 'reservation_rejected',
    //         });

    //         return {
    //             success: true,
    //             message: `Room reservation ${status} successfully.`,
    //         };
    //     } catch (err) {
    //         await conn.rollback();
    //         throw err;
    //     } finally {
    //         conn.release();
    //     }
    // }
    async reviewReservation(reservationId, reviewData, adminUserId, ip) {
        const { status } = reviewData; // 'approved' | 'rejected'
        const conn = await pool.getConnection();

        try {
            await conn.beginTransaction();

            const [rows] = await conn.query(
                `SELECT rr.*, r.room_name, subj.subject_code, ys.section_name
         FROM room_reservations rr
         JOIN rooms r ON rr.room_id = r.id
         JOIN subjects subj ON rr.subject_id = subj.id
         JOIN year_sections ys ON rr.section_id = ys.id
         WHERE rr.id = ? FOR UPDATE`,
                [Number(reservationId)]
            );
            if (rows.length === 0) {
                throw new Error('Room reservation not found.');
            }
            const current = rows[0];

            if (current.status !== 'pending') {
                throw new Error(`Cannot ${status} a reservation that is already ${current.status}.`);
            }

            const dateStr = this.formatDateManila(current.reservation_date);
            let createdSchedule = null;

            if (status === 'approved') {
                await this.checkSlotConflict(conn, {
                    semesterId: current.semester_id,
                    roomId: current.room_id,
                    instructorId: current.instructor_id,
                    sectionId: current.section_id,
                    reservationDate: dateStr,
                    startTime: current.start_time,
                    endTime: current.end_time,
                    excludeReservationId: current.id,
                });

                // Insert approved reservation into schedules & schedule_per_day inside the same transaction
                createdSchedule = await ScheduleService.createSingleDateSchedule(
                    {
                        semester_id: current.semester_id,
                        room_id: current.room_id,
                        instructor_id: current.instructor_id,
                        subject_id: current.subject_id,
                        section_id: current.section_id,
                        date: dateStr,
                        start_time: current.start_time,
                        end_time: current.end_time,
                        delivery_mode: current.delivery_mode || 'synchronous',
                    },
                    { userId: Number(adminUserId), role: 'admin' },
                    ip,
                    {
                        conn,
                        skipNotification: true,
                        sourceReservationId: Number(reservationId),
                    }
                );
            }

            await conn.query(
                `UPDATE room_reservations
         SET status = ?, reviewed_by = ?, reviewed_at = NOW()
         WHERE id = ?`,
                [status, Number(adminUserId), Number(reservationId)]
            );

            await logActivity(
                conn,
                adminUserId,
                'admin',
                `ROOM_RESERVATION_${status.toUpperCase()}`,
                'room_reservations',
                Number(reservationId),
                {
                    previousStatus: current.status,
                    newStatus: status,
                    ...(createdSchedule && {
                        schedule_id: createdSchedule.schedule_id,
                        occurrence_id: createdSchedule.occurrence_id,
                    }),
                },
                ip
            );

            await conn.commit();

            await notificationService.createNotification(null, {
                userId: current.instructor_id,
                title: `Room Reservation ${status === 'approved' ? 'Approved' : 'Rejected'}`,
                message:
                    status === 'approved'
                        ? `Your reservation for ${current.room_name} (${current.subject_code} - ${current.section_name}) on ${dateStr} (${String(current.start_time).slice(0, 5)} - ${String(current.end_time).slice(0, 5)}) was approved and added to the class schedule.`
                        : `Your reservation for ${current.room_name} (${current.subject_code} - ${current.section_name}) on ${dateStr} (${String(current.start_time).slice(0, 5)} - ${String(current.end_time).slice(0, 5)}) was rejected.`,
                type: status === 'approved' ? 'reservation_approved' : 'reservation_rejected',
            });

            return {
                success: true,
                message:
                    status === 'approved'
                        ? 'Room reservation approved and added to schedule successfully.'
                        : 'Room reservation rejected successfully.',
                ...(createdSchedule && {
                    schedule_id: createdSchedule.schedule_id,
                    occurrence_id: createdSchedule.occurrence_id,
                }),
            };
        } catch (err) {
            await conn.rollback();
            throw err;
        } finally {
            conn.release();
        }
    }

    async cancelReservation(reservationId, instructorUserId, ip) {
        const conn = await pool.getConnection();

        try {
            await conn.beginTransaction();

            const [rows] = await conn.query(
                `SELECT rr.*, r.room_name, subj.subject_code, ys.section_name
         FROM room_reservations rr
         JOIN rooms r ON rr.room_id = r.id
         JOIN subjects subj ON rr.subject_id = subj.id
         JOIN year_sections ys ON rr.section_id = ys.id
         WHERE rr.id = ? FOR UPDATE`,
                [Number(reservationId)]
            );
            if (rows.length === 0) {
                throw new Error('Room reservation not found.');
            }
            const current = rows[0];

            if (Number(current.instructor_id) !== Number(instructorUserId)) {
                throw new Error('You can only cancel your own room reservations.');
            }

            if (current.status !== 'pending') {
                throw new Error(`Cannot cancel a reservation with status "${current.status}". Only pending reservations can be cancelled.`);
            }

            await conn.query(
                `UPDATE room_reservations
         SET status = 'cancelled'
         WHERE id = ?`,
                [Number(reservationId)]
            );

            await logActivity(
                conn,
                instructorUserId,
                'instructor',
                'ROOM_RESERVATION_CANCELLED',
                'room_reservations',
                Number(reservationId),
                { previousStatus: current.status, newStatus: 'cancelled' },
                ip
            );

            await conn.commit();

            return {
                success: true,
                message: 'Room reservation cancelled successfully.',
            };
        } catch (err) {
            await conn.rollback();
            throw err;
        } finally {
            conn.release();
        }
    }
}

module.exports = new RoomReservationService();