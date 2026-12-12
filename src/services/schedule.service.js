const pool = require('../config/database');
const { logActivity } = require('../utils/logger');
const notificationService = require('./notification.service');

const FULL_DAYS = [
    'Sunday',
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
    'Saturday',
];

const DAY_MAP = {
    sun: 0,
    sunday: 0,
    mon: 1,
    monday: 1,
    tue: 2,
    tuesday: 2,
    wed: 3,
    wednesday: 3,
    thu: 4,
    thursday: 4,
    fri: 5,
    friday: 5,
    sat: 6,
    saturday: 6,
};

class ScheduleService {
    normalizeTime(timeStr) {
        const str = String(timeStr).trim();
        return /^\d{2}:\d{2}$/.test(str) ? `${str}:00` : str;
    }

    toSec(timeStr) {
        const [h = 0, m = 0, s = 0] = String(timeStr).split(':').map(Number);
        return h * 3600 + m * 60 + s;
    }

    dayToIndex(day) {
        if (day === null || day === undefined) return null;
        if (typeof day === 'number' || /^\d+$/.test(String(day).trim())) {
            const idx = Number(day);
            return idx >= 0 && idx <= 6 ? idx : null;
        }
        const key = String(day).trim().toLowerCase();
        if (DAY_MAP[key] !== undefined) return DAY_MAP[key];
        const shortKey = key.slice(0, 3);
        return DAY_MAP[shortKey] !== undefined ? DAY_MAP[shortKey] : null;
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

    getManilaNow() {
        const formatter = new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Manila',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: false,
        });
        const parts = Object.fromEntries(
            formatter.formatToParts(new Date()).map((p) => [p.type, p.value])
        );
        return {
            dateStr: `${parts.year}-${parts.month}-${parts.day}`,
            timeStr: `${parts.hour}:${parts.minute}:${parts.second}`,
        };
    }

    getDayOfWeekFromDateStr(dateStr) {
        const [y, m, d] = dateStr.split('-').map(Number);
        const utcDate = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
        return FULL_DAYS[utcDate.getUTCDay()];
    }

    enumerateDatesInRange(startDateStr, endDateStr, dayIndexSet) {
        const dates = [];
        const [sy, sm, sd] = startDateStr.split('-').map(Number);
        const [ey, em, ed] = endDateStr.split('-').map(Number);

        const cursor = new Date(Date.UTC(sy, sm - 1, sd, 12, 0, 0));
        const end = new Date(Date.UTC(ey, em - 1, ed, 12, 0, 0));

        while (cursor <= end) {
            const idx = cursor.getUTCDay();
            if (dayIndexSet.has(idx)) {
                const yyyy = cursor.getUTCFullYear();
                const mm = String(cursor.getUTCMonth() + 1).padStart(2, '0');
                const dd = String(cursor.getUTCDate()).padStart(2, '0');
                dates.push({
                    dateStr: `${yyyy}-${mm}-${dd}`,
                    dayOfWeek: FULL_DAYS[idx],
                });
            }
            cursor.setUTCDate(cursor.getUTCDate() + 1);
        }

        return dates;
    }

    async getActiveSemester() {
        const [rows] = await pool.query(
            'SELECT * FROM semesters WHERE is_active = 1 AND is_archived = 0 LIMIT 1'
        );
        return rows[0] || null;
    }

    async validateEntities(conn, { semester_id, room_id, instructor_id, subject_id, section_id }) {
        if (semester_id !== undefined) {
            const [semRows] = await conn.query(
                'SELECT * FROM semesters WHERE id = ? AND is_archived = 0',
                [semester_id]
            );
            if (semRows.length === 0) {
                throw new Error('INVALID_SEMESTER_ID');
            }
            if (!semRows[0].is_active) {
                throw new Error('SEMESTER_NOT_ACTIVE');
            }
        }

        if (room_id !== undefined) {
            const [roomRows] = await conn.query(
                'SELECT id, room_name, status, is_archived FROM rooms WHERE id = ?',
                [room_id]
            );
            if (roomRows.length === 0 || roomRows[0].is_archived) {
                throw new Error('ROOM_NOT_AVAILABLE');
            }
            if (roomRows[0].status !== 'available') {
                throw new Error(`ROOM_STATUS_${String(roomRows[0].status).toUpperCase()}`);
            }
        }

        if (instructor_id !== undefined) {
            const [insRows] = await conn.query(
                `SELECT u.id, u.status
         FROM users u
         JOIN user_roles ur ON u.id = ur.user_id
         JOIN roles r ON ur.role_id = r.id
         WHERE u.id = ? AND r.name = 'instructor'`,
                [instructor_id]
            );
            if (insRows.length === 0) {
                throw new Error('INVALID_INSTRUCTOR_ID');
            }
            if (insRows[0].status !== 'active') {
                throw new Error('INSTRUCTOR_NOT_ACTIVE');
            }
        }

        if (subject_id !== undefined) {
            const [subjRows] = await conn.query(
                'SELECT id FROM subjects WHERE id = ? AND is_archived = 0',
                [subject_id]
            );
            if (subjRows.length === 0) {
                throw new Error('INVALID_SUBJECT_ID');
            }
        }

        if (section_id !== undefined) {
            const [secRows] = await conn.query(
                'SELECT id FROM year_sections WHERE id = ? AND is_archived = 0',
                [section_id]
            );
            if (secRows.length === 0) {
                throw new Error('INVALID_SECTION_ID');
            }
        }
    }

    async checkSlotConflict(
        conn,
        {
            semester_id,
            room_id,
            instructor_id,
            section_id,
            dateStr,
            startTime,
            endTime,
            excludeScheduleId = null,
            excludeOccurrenceId = null,
        }
    ) {
        // 1. Check overlapping class occurrences (same room, or same instructor, or same section)
        let schedSql = `
      SELECT spd.id AS occurrence_id, spd.schedule_date, s.id AS schedule_id,
             s.room_id, s.instructor_id, s.section_id, s.start_time, s.end_time
      FROM schedule_per_day spd
      JOIN schedules s ON spd.schedule_id = s.id
      WHERE s.semester_id = ?
        AND spd.schedule_date = ?
        AND s.start_time < ?
        AND s.end_time > ?
        AND (s.room_id = ? OR s.instructor_id = ? OR s.section_id = ?)
    `;
        const schedParams = [
            semester_id,
            dateStr,
            endTime,
            startTime,
            room_id,
            instructor_id,
            section_id,
        ];

        if (excludeScheduleId) {
            schedSql += ' AND s.id != ?';
            schedParams.push(excludeScheduleId);
        }
        if (excludeOccurrenceId) {
            schedSql += ' AND spd.id != ?';
            schedParams.push(excludeOccurrenceId);
        }

        const [schedConflicts] = await conn.query(schedSql, schedParams);
        if (schedConflicts.length > 0) {
            const conflict = schedConflicts[0];
            if (Number(conflict.room_id) === Number(room_id)) {
                throw new Error(`SCHEDULE_OVERLAP:${dateStr}`);
            }
            if (Number(conflict.instructor_id) === Number(instructor_id)) {
                throw new Error(`INSTRUCTOR_CONFLICT:${dateStr}`);
            }
            throw new Error(`SECTION_CONFLICT:${dateStr}`);
        }

        // 2. Check approved room reservations on the same room, date, and time window
        const [resConflicts] = await conn.query(
            `SELECT id
       FROM room_reservations
       WHERE semester_id = ?
         AND room_id = ?
         AND reservation_date = ?
         AND status = 'approved'
         AND start_time < ?
         AND end_time > ?`,
            [semester_id, room_id, dateStr, endTime, startTime]
        );

        if (resConflicts.length > 0) {
            throw new Error(`RESERVATION_CONFLICT:${dateStr}`);
        }
    }

    async createSchedule(data, actor, ip) {
        const {
            semester_id,
            room_id,
            instructor_id,
            subject_id,
            section_id,
            start_time,
            end_time,
            delivery_mode = 'synchronous',
            days,
        } = data;

        const normStart = this.normalizeTime(start_time);
        const normEnd = this.normalizeTime(end_time);

        if (this.toSec(normStart) >= this.toSec(normEnd)) {
            throw new Error('INVALID_TIME_RANGE');
        }

        const dayIndexSet = new Set(days.map((d) => this.dayToIndex(d)).filter((x) => x !== null));
        if (dayIndexSet.size === 0) {
            throw new Error('INVALID_DAYS_PAYLOAD');
        }

        const conn = await pool.getConnection();
        try {
            await conn.beginTransaction();

            await this.validateEntities(conn, {
                semester_id,
                room_id,
                instructor_id,
                subject_id,
                section_id,
            });

            const [semRows] = await conn.query('SELECT start_date, end_date FROM semesters WHERE id = ?', [
                semester_id,
            ]);
            const semStart = this.formatDateManila(semRows[0].start_date);
            const semEnd = this.formatDateManila(semRows[0].end_date);

            if (!semStart || !semEnd || semStart > semEnd) {
                throw new Error('SEMESTER_DATES_INVALID');
            }

            const occurrences = this.enumerateDatesInRange(semStart, semEnd, dayIndexSet);
            if (occurrences.length === 0) {
                throw new Error('NO_OCCURRENCES_GENERATED');
            }

            for (const occ of occurrences) {
                await this.checkSlotConflict(conn, {
                    semester_id,
                    room_id,
                    instructor_id,
                    section_id,
                    dateStr: occ.dateStr,
                    startTime: normStart,
                    endTime: normEnd,
                });
            }

            const [schedResult] = await conn.query(
                `INSERT INTO schedules
          (semester_id, room_id, instructor_id, subject_id, section_id, start_time, end_time, delivery_mode)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    semester_id,
                    room_id,
                    instructor_id,
                    subject_id,
                    section_id,
                    normStart,
                    normEnd,
                    delivery_mode,
                ]
            );
            const scheduleId = schedResult.insertId;

            const dayValues = occurrences.map((occ) => [scheduleId, occ.dateStr, occ.dayOfWeek]);
            await conn.query(
                'INSERT INTO schedule_per_day (schedule_id, schedule_date, day_of_week) VALUES ?',
                [dayValues]
            );

            await logActivity(
                conn,
                actor?.userId || null,
                actor?.role || 'admin',
                'CREATE_SCHEDULE',
                'schedules',
                scheduleId,
                {
                    semester_id,
                    room_id,
                    instructor_id,
                    subject_id,
                    section_id,
                    start_time: normStart,
                    end_time: normEnd,
                    delivery_mode,
                    occurrences_count: occurrences.length,
                },
                ip
            );

            await conn.commit();

            await notificationService.createNotification(null, {
                userId: instructor_id,
                title: 'New Class Schedule Assigned',
                message: `A recurring ${delivery_mode} schedule (${normStart.slice(0, 5)} - ${normEnd.slice(0, 5)}) was assigned to you (${occurrences.length} sessions).`,
                type: 'schedule_created',
            });

            return {
                schedule_id: scheduleId,
                occurrences_count: occurrences.length,
            };
        } catch (err) {
            await conn.rollback();
            throw err;
        } finally {
            conn.release();
        }
    }

    // async createSingleDateSchedule(data, actor, ip) {
    //     const {
    //         semester_id,
    //         room_id,
    //         instructor_id,
    //         subject_id,
    //         section_id,
    //         date,
    //         start_time,
    //         end_time,
    //         delivery_mode = 'synchronous',
    //     } = data;

    //     const normStart = this.normalizeTime(start_time);
    //     const normEnd = this.normalizeTime(end_time);

    //     if (this.toSec(normStart) >= this.toSec(normEnd)) {
    //         throw new Error('INVALID_TIME_RANGE');
    //     }

    //     const conn = await pool.getConnection();
    //     try {
    //         await conn.beginTransaction();

    //         await this.validateEntities(conn, {
    //             semester_id,
    //             room_id,
    //             instructor_id,
    //             subject_id,
    //             section_id,
    //         });

    //         const [semRows] = await conn.query('SELECT start_date, end_date FROM semesters WHERE id = ?', [
    //             semester_id,
    //         ]);
    //         const semStart = this.formatDateManila(semRows[0].start_date);
    //         const semEnd = this.formatDateManila(semRows[0].end_date);

    //         if (date < semStart || date > semEnd) {
    //             throw new Error('DATE_OUTSIDE_SEMESTER');
    //         }

    //         await this.checkSlotConflict(conn, {
    //             semester_id,
    //             room_id,
    //             instructor_id,
    //             section_id,
    //             dateStr: date,
    //             startTime: normStart,
    //             endTime: normEnd,
    //         });

    //         const dayOfWeek = this.getDayOfWeekFromDateStr(date);

    //         const [schedResult] = await conn.query(
    //             `INSERT INTO schedules
    //       (semester_id, room_id, instructor_id, subject_id, section_id, start_time, end_time, delivery_mode)
    //      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    //             [
    //                 semester_id,
    //                 room_id,
    //                 instructor_id,
    //                 subject_id,
    //                 section_id,
    //                 normStart,
    //                 normEnd,
    //                 delivery_mode,
    //             ]
    //         );
    //         const scheduleId = schedResult.insertId;

    //         const [occResult] = await conn.query(
    //             'INSERT INTO schedule_per_day (schedule_id, schedule_date, day_of_week) VALUES (?, ?, ?)',
    //             [scheduleId, date, dayOfWeek]
    //         );

    //         await logActivity(
    //             conn,
    //             actor?.userId || null,
    //             actor?.role || 'admin',
    //             'CREATE_SINGLE_DATE_SCHEDULE',
    //             'schedules',
    //             scheduleId,
    //             {
    //                 occurrence_id: occResult.insertId,
    //                 semester_id,
    //                 room_id,
    //                 instructor_id,
    //                 subject_id,
    //                 section_id,
    //                 date,
    //                 day_of_week: dayOfWeek,
    //                 start_time: normStart,
    //                 end_time: normEnd,
    //                 delivery_mode,
    //             },
    //             ip
    //         );

    //         await conn.commit();

    //         await notificationService.createNotification(null, {
    //             userId: instructor_id,
    //             title: 'Single-Date Class Schedule Added',
    //             message: `A ${delivery_mode} class session was scheduled on ${date} (${normStart.slice(0, 5)} - ${normEnd.slice(0, 5)}).`,
    //             type: 'schedule_created',
    //         });

    //         return {
    //             schedule_id: scheduleId,
    //             occurrence_id: occResult.insertId,
    //             day_of_week: dayOfWeek,
    //         };
    //     } catch (err) {
    //         await conn.rollback();
    //         throw err;
    //     } finally {
    //         conn.release();
    //     }
    // }
    async createSingleDateSchedule(data, actor, ip, options = {}) {
        const {
            semester_id,
            room_id,
            instructor_id,
            subject_id,
            section_id,
            date,
            start_time,
            end_time,
            delivery_mode = 'synchronous',
        } = data;

        const normStart = this.normalizeTime(start_time);
        const normEnd = this.normalizeTime(end_time);

        if (this.toSec(normStart) >= this.toSec(normEnd)) {
            const err = new Error('End time must be later than start time.');
            err.code = 'INVALID_TIME_RANGE';
            throw err;
        }

        const externalConn = options.conn || null;
        const conn = externalConn || (await pool.getConnection());
        const ownsTransaction = !externalConn;

        try {
            if (ownsTransaction) {
                await conn.beginTransaction();
            }

            await this.validateEntities(conn, {
                semester_id,
                room_id,
                instructor_id,
                subject_id,
                section_id,
            });

            const [semRows] = await conn.query(
                'SELECT start_date, end_date FROM semesters WHERE id = ?',
                [semester_id]
            );
            const semStart = this.formatDateManila(semRows[0].start_date);
            const semEnd = this.formatDateManila(semRows[0].end_date);

            if (date < semStart || date > semEnd) {
                const err = new Error('Reservation date falls outside the selected semester dates.');
                err.code = 'DATE_OUTSIDE_SEMESTER';
                throw err;
            }

            await this.checkSlotConflict(conn, {
                semester_id,
                room_id,
                instructor_id,
                section_id,
                dateStr: date,
                startTime: normStart,
                endTime: normEnd,
            });

            const dayOfWeek = this.getDayOfWeekFromDateStr(date);

            const [schedResult] = await conn.query(
                `INSERT INTO schedules
          (semester_id, room_id, instructor_id, subject_id, section_id, start_time, end_time, delivery_mode)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    semester_id,
                    room_id,
                    instructor_id,
                    subject_id,
                    section_id,
                    normStart,
                    normEnd,
                    delivery_mode,
                ]
            );
            const scheduleId = schedResult.insertId;

            const [occResult] = await conn.query(
                'INSERT INTO schedule_per_day (schedule_id, schedule_date, day_of_week) VALUES (?, ?, ?)',
                [scheduleId, date, dayOfWeek]
            );

            await logActivity(
                conn,
                actor?.userId || null,
                actor?.role || 'admin',
                'CREATE_SINGLE_DATE_SCHEDULE',
                'schedules',
                scheduleId,
                {
                    occurrence_id: occResult.insertId,
                    semester_id,
                    room_id,
                    instructor_id,
                    subject_id,
                    section_id,
                    date,
                    day_of_week: dayOfWeek,
                    start_time: normStart,
                    end_time: normEnd,
                    delivery_mode,
                    ...(options.sourceReservationId && {
                        source_reservation_id: options.sourceReservationId,
                    }),
                },
                ip
            );

            if (ownsTransaction) {
                await conn.commit();
            }

            if (!options.skipNotification) {
                await notificationService.createNotification(null, {
                    userId: instructor_id,
                    title: 'Single-Date Class Schedule Added',
                    message: `A ${delivery_mode} class session was scheduled on ${date} (${normStart.slice(0, 5)} - ${normEnd.slice(0, 5)}).`,
                    type: 'schedule_created',
                });
            }

            return {
                schedule_id: scheduleId,
                occurrence_id: occResult.insertId,
                day_of_week: dayOfWeek,
            };
        } catch (err) {
            if (ownsTransaction) {
                await conn.rollback();
            }
            throw err;
        } finally {
            if (ownsTransaction) {
                conn.release();
            }
        }
    }

    async getScheduleByRoom(roomId, semesterId = null) {
        let targetSemId = semesterId;
        if (!targetSemId) {
            const activeSem = await this.getActiveSemester();
            if (!activeSem) {
                throw new Error('NO_ACTIVE_SEMESTER');
            }
            targetSemId = activeSem.id;
        }

        const [rows] = await pool.query(
            `SELECT
        s.id AS schedule_id,
        s.semester_id,
        s.room_id,
        r.room_name,
        s.subject_id,
        subj.subject_code,
        subj.subject_description,
        s.instructor_id,
        CONCAT(u.first_name, ' ', u.last_name) AS instructor_name,
        u.email AS instructor_email,
        s.section_id,
        ys.section_name,
        s.start_time,
        s.end_time,
        s.delivery_mode,
        GROUP_CONCAT(DISTINCT spd.day_of_week ORDER BY FIELD(spd.day_of_week, 'Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday')) AS days,
        COUNT(spd.id) AS occurrences_count
       FROM schedules s
       LEFT JOIN schedule_per_day spd ON s.id = spd.schedule_id
       LEFT JOIN rooms r ON s.room_id = r.id
       LEFT JOIN subjects subj ON s.subject_id = subj.id
       LEFT JOIN users u ON s.instructor_id = u.id
       LEFT JOIN year_sections ys ON s.section_id = ys.id
       WHERE s.room_id = ? AND s.semester_id = ?
       GROUP BY s.id
       ORDER BY s.start_time ASC`,
            [Number(roomId), Number(targetSemId)]
        );

        return rows.map((row) => ({
            ...row,
            days: row.days ? row.days.split(',') : [],
        }));
    }

    async getRoomTimetable(roomId, weekStart, weekEnd) {
        const semester = await this.getActiveSemester();
        if (!semester) {
            throw new Error('NO_ACTIVE_SEMESTER');
        }

        const semStartStr = this.formatDateManila(semester.start_date);
        const semEndStr = this.formatDateManila(semester.end_date);
        const start = weekStart || semStartStr;
        const end =
            weekEnd ||
            this.enumerateDatesInRange(start, semEndStr, new Set([0, 1, 2, 3, 4, 5, 6]))
                .slice(0, 7)
                .pop()?.dateStr ||
            start;

        const [schedRows] = await pool.query(
            `SELECT
        spd.id AS occurrence_id,
        spd.schedule_id,
        spd.schedule_date,
        spd.day_of_week,
        s.start_time,
        s.end_time,
        s.delivery_mode,
        s.subject_id,
        subj.subject_code,
        subj.subject_description,
        s.instructor_id,
        u.first_name,
        u.last_name,
        CONCAT(u.first_name, ' ', u.last_name) AS instructor_name,
        r.room_name,
        s.section_id,
        ys.section_name
       FROM schedule_per_day spd
       JOIN schedules s ON spd.schedule_id = s.id
       JOIN subjects subj ON s.subject_id = subj.id
       JOIN users u ON s.instructor_id = u.id
       JOIN rooms r ON s.room_id = r.id
       JOIN year_sections ys ON s.section_id = ys.id
       WHERE s.room_id = ?
         AND s.semester_id = ?
         AND spd.schedule_date BETWEEN ? AND ?
       ORDER BY spd.schedule_date ASC, s.start_time ASC`,
            [Number(roomId), semester.id, start, end]
        );

        const grouped = {};
        for (const row of schedRows) {
            if (!grouped[row.day_of_week]) grouped[row.day_of_week] = [];
            grouped[row.day_of_week].push({
                ...row,
                schedule_date: this.formatDateManila(row.schedule_date),
                type: 'schedule',
            });
        }

        return {
            semester: {
                id: semester.id,
                semester_name: semester.semester_name,
                school_year: semester.school_year,
            },
            week_range: { start, end },
            timetable: grouped,
        };
    }

    async getAllSchedules(filters = {}) {
        const { includePast = false, semesterId = null } = filters;
        let targetSemId = semesterId;

        if (!targetSemId) {
            const activeSem = await this.getActiveSemester();
            if (!activeSem) {
                throw new Error('NO_ACTIVE_SEMESTER');
            }
            targetSemId = activeSem.id;
        }

        const { dateStr: currentDate, timeStr: currentTime } = this.getManilaNow();

        let sql = `
      SELECT
        spd.id AS occurrence_id,
        s.id AS schedule_id,
        s.semester_id,
        s.room_id,
        r.room_name,
        s.subject_id,
        subj.subject_code,
        subj.subject_description,
        s.instructor_id,
        CONCAT(u.first_name, ' ', u.last_name) AS instructor_name,
        s.section_id,
        ys.section_name,
        s.start_time,
        s.end_time,
        s.delivery_mode,
        spd.schedule_date,
        spd.day_of_week
      FROM schedule_per_day spd
      JOIN schedules s ON spd.schedule_id = s.id
      JOIN rooms r ON s.room_id = r.id
      JOIN subjects subj ON s.subject_id = subj.id
      JOIN users u ON s.instructor_id = u.id
      JOIN year_sections ys ON s.section_id = ys.id
      WHERE s.semester_id = ?
    `;
        const params = [Number(targetSemId)];

        if (!includePast || includePast === 'false') {
            sql += `
        AND (
          spd.schedule_date > ?
          OR (spd.schedule_date = ? AND s.end_time >= ?)
        )
      `;
            params.push(currentDate, currentDate, currentTime);
        }

        sql += ' ORDER BY spd.schedule_date ASC, s.start_time ASC';

        const [rows] = await pool.query(sql, params);
        return rows.map((row) => ({
            ...row,
            schedule_date: this.formatDateManila(row.schedule_date),
        }));
    }

    async updateSchedule(id, data, actor, ip) {
        const scheduleId = Number(id);
        const conn = await pool.getConnection();

        try {
            await conn.beginTransaction();

            const [existingRows] = await conn.query('SELECT * FROM schedules WHERE id = ? FOR UPDATE', [
                scheduleId,
            ]);
            if (existingRows.length === 0) {
                throw new Error('SCHEDULE_NOT_FOUND');
            }
            const current = existingRows[0];

            const nextSemesterId = data.semester_id ?? current.semester_id;
            const nextRoomId = data.room_id ?? current.room_id;
            const nextInstructorId = data.instructor_id ?? current.instructor_id;
            const nextSubjectId = data.subject_id ?? current.subject_id;
            const nextSectionId = data.section_id ?? current.section_id;
            const nextStartTime = data.start_time ? this.normalizeTime(data.start_time) : current.start_time;
            const nextEndTime = data.end_time ? this.normalizeTime(data.end_time) : current.end_time;
            const nextDeliveryMode = data.delivery_mode ?? current.delivery_mode;

            if (this.toSec(nextStartTime) >= this.toSec(nextEndTime)) {
                throw new Error('INVALID_TIME_RANGE');
            }

            await this.validateEntities(conn, {
                semester_id: nextSemesterId,
                room_id: nextRoomId,
                instructor_id: nextInstructorId,
                subject_id: nextSubjectId,
                section_id: nextSectionId,
            });

            const [semRows] = await conn.query('SELECT start_date, end_date FROM semesters WHERE id = ?', [
                nextSemesterId,
            ]);
            const semStart = this.formatDateManila(semRows[0].start_date);
            const semEnd = this.formatDateManila(semRows[0].end_date);

            let occurrences;
            if (Array.isArray(data.days) && data.days.length > 0) {
                const dayIndexSet = new Set(
                    data.days.map((d) => this.dayToIndex(d)).filter((x) => x !== null)
                );
                if (dayIndexSet.size === 0) {
                    throw new Error('INVALID_DAYS_PAYLOAD');
                }
                occurrences = this.enumerateDatesInRange(semStart, semEnd, dayIndexSet);
            } else {
                const [oldDays] = await conn.query(
                    'SELECT DISTINCT day_of_week FROM schedule_per_day WHERE schedule_id = ?',
                    [scheduleId]
                );
                const dayIndexSet = new Set(
                    oldDays.map((r) => this.dayToIndex(r.day_of_week)).filter((x) => x !== null)
                );
                occurrences = this.enumerateDatesInRange(semStart, semEnd, dayIndexSet);
            }

            if (occurrences.length === 0) {
                throw new Error('NO_OCCURRENCES_GENERATED');
            }

            for (const occ of occurrences) {
                await this.checkSlotConflict(conn, {
                    semester_id: nextSemesterId,
                    room_id: nextRoomId,
                    instructor_id: nextInstructorId,
                    section_id: nextSectionId,
                    dateStr: occ.dateStr,
                    startTime: nextStartTime,
                    endTime: nextEndTime,
                    excludeScheduleId: scheduleId,
                });
            }

            await conn.query(
                `UPDATE schedules
         SET semester_id = ?, room_id = ?, instructor_id = ?, subject_id = ?,
             section_id = ?, start_time = ?, end_time = ?, delivery_mode = ?
         WHERE id = ?`,
                [
                    nextSemesterId,
                    nextRoomId,
                    nextInstructorId,
                    nextSubjectId,
                    nextSectionId,
                    nextStartTime,
                    nextEndTime,
                    nextDeliveryMode,
                    scheduleId,
                ]
            );

            await conn.query('DELETE FROM schedule_per_day WHERE schedule_id = ?', [scheduleId]);

            const dayValues = occurrences.map((occ) => [scheduleId, occ.dateStr, occ.dayOfWeek]);
            await conn.query(
                'INSERT INTO schedule_per_day (schedule_id, schedule_date, day_of_week) VALUES ?',
                [dayValues]
            );

            await logActivity(
                conn,
                actor?.userId || null,
                actor?.role || 'admin',
                'UPDATE_SCHEDULE',
                'schedules',
                scheduleId,
                {
                    semester_id: nextSemesterId,
                    room_id: nextRoomId,
                    instructor_id: nextInstructorId,
                    subject_id: nextSubjectId,
                    section_id: nextSectionId,
                    start_time: nextStartTime,
                    end_time: nextEndTime,
                    delivery_mode: nextDeliveryMode,
                    occurrences_count: occurrences.length,
                },
                ip
            );

            await conn.commit();

            await notificationService.createNotification(null, {
                userId: nextInstructorId,
                title: 'Class Schedule Updated',
                message: `Your class schedule (${nextStartTime.slice(0, 5)} - ${nextEndTime.slice(0, 5)}, ${nextDeliveryMode}) has been updated.`,
                type: 'schedule_updated',
            });

            return {
                schedule_id: scheduleId,
                occurrences_count: occurrences.length,
            };
        } catch (err) {
            await conn.rollback();
            throw err;
        } finally {
            conn.release();
        }
    }

    async updateScheduleTime(payload, actor, ip) {
        const occurrenceId = Number(payload.occurrence_id || payload.oid);
        const roomId = Number(payload.room_id);
        const dateStr = payload.date;
        const normStart = this.normalizeTime(payload.start_time);
        const normEnd = this.normalizeTime(payload.end_time);

        if (this.toSec(normStart) >= this.toSec(normEnd)) {
            throw new Error('INVALID_TIME_RANGE');
        }

        const conn = await pool.getConnection();
        try {
            await conn.beginTransaction();

            const [occRows] = await conn.query(
                `SELECT spd.*, s.semester_id, s.instructor_id, s.subject_id, s.section_id, s.delivery_mode
         FROM schedule_per_day spd
         JOIN schedules s ON spd.schedule_id = s.id
         WHERE spd.id = ? FOR UPDATE`,
                [occurrenceId]
            );
            if (occRows.length === 0) {
                throw new Error('OCCURRENCE_NOT_FOUND');
            }
            const original = occRows[0];

            await this.validateEntities(conn, {
                semester_id: original.semester_id,
                room_id: roomId,
                instructor_id: original.instructor_id,
                subject_id: original.subject_id,
                section_id: original.section_id,
            });

            await this.checkSlotConflict(conn, {
                semester_id: original.semester_id,
                room_id: roomId,
                instructor_id: original.instructor_id,
                section_id: original.section_id,
                dateStr,
                startTime: normStart,
                endTime: normEnd,
                excludeOccurrenceId: occurrenceId,
            });

            const nextDeliveryMode = payload.delivery_mode || original.delivery_mode;

            const [newSchedResult] = await conn.query(
                `INSERT INTO schedules
          (semester_id, room_id, instructor_id, subject_id, section_id, start_time, end_time, delivery_mode)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    original.semester_id,
                    roomId,
                    original.instructor_id,
                    original.subject_id,
                    original.section_id,
                    normStart,
                    normEnd,
                    nextDeliveryMode,
                ]
            );
            const newScheduleId = newSchedResult.insertId;
            const dayOfWeek = this.getDayOfWeekFromDateStr(dateStr);

            await conn.query(
                `UPDATE schedule_per_day
         SET schedule_id = ?, schedule_date = ?, day_of_week = ?
         WHERE id = ?`,
                [newScheduleId, dateStr, dayOfWeek, occurrenceId]
            );

            await logActivity(
                conn,
                actor?.userId || null,
                actor?.role || 'admin',
                'RESCHEDULE_OCCURRENCE',
                'schedules',
                newScheduleId,
                {
                    occurrence_id: occurrenceId,
                    previous_schedule_id: original.schedule_id,
                    date: dateStr,
                    day_of_week: dayOfWeek,
                    start_time: normStart,
                    end_time: normEnd,
                    room_id: roomId,
                },
                ip
            );

            await conn.commit();

            await notificationService.createNotification(null, {
                userId: original.instructor_id,
                title: 'Class Session Rescheduled',
                message: `Your class session on ${dateStr} was moved to ${normStart.slice(0, 5)} - ${normEnd.slice(0, 5)}.`,
                type: 'schedule_updated',
            });

            return {
                occurrence_id: occurrenceId,
                schedule_id: newScheduleId,
                date: dateStr,
                day_of_week: dayOfWeek,
                start_time: normStart,
                end_time: normEnd,
                room_id: roomId,
            };
        } catch (err) {
            await conn.rollback();
            throw err;
        } finally {
            conn.release();
        }
    }

    async deleteSchedules(idsString, actor, ip) {
        const idList = String(idsString || '')
            .split(',')
            .map((s) => Number(s.trim()))
            .filter((n) => Number.isInteger(n) && n > 0);

        if (idList.length === 0) {
            throw new Error('NO_IDS_PROVIDED');
        }

        const conn = await pool.getConnection();
        try {
            await conn.beginTransaction();

            const [affected] = await conn.query('SELECT id, instructor_id FROM schedules WHERE id IN (?)', [
                idList,
            ]);

            await conn.query('DELETE FROM schedule_per_day WHERE schedule_id IN (?)', [idList]);
            await conn.query('DELETE FROM schedules WHERE id IN (?)', [idList]);

            await logActivity(
                conn,
                actor?.userId || null,
                actor?.role || 'admin',
                'BULK_DELETE_SCHEDULES',
                'schedules',
                null,
                { deleted_ids: idList, deleted_count: affected.length },
                ip
            );

            await conn.commit();
            return { deleted_count: affected.length };
        } catch (err) {
            await conn.rollback();
            throw err;
        } finally {
            conn.release();
        }
    }

    async deleteSpecificOccurrence(occurrenceId, actor, ip) {
        const id = Number(occurrenceId);
        const conn = await pool.getConnection();

        try {
            await conn.beginTransaction();

            const [rows] = await conn.query(
                `SELECT
          spd.*,
          s.room_id,
          s.instructor_id,
          s.subject_id,
          s.section_id,
          s.start_time,
          s.end_time,
          r.room_name,
          subj.subject_code,
          CONCAT(u.first_name, ' ', u.last_name) AS instructor_name
         FROM schedule_per_day spd
         JOIN schedules s ON spd.schedule_id = s.id
         JOIN rooms r ON s.room_id = r.id
         JOIN subjects subj ON s.subject_id = subj.id
         JOIN users u ON s.instructor_id = u.id
         WHERE spd.id = ? FOR UPDATE`,
                [id]
            );

            if (rows.length === 0) {
                throw new Error('OCCURRENCE_NOT_FOUND');
            }
            const occ = rows[0];
            const dateStr = this.formatDateManila(occ.schedule_date);

            await conn.query('DELETE FROM schedule_per_day WHERE id = ?', [id]);

            await logActivity(
                conn,
                actor?.userId || null,
                actor?.role || 'admin',
                'DELETE_SCHEDULE_OCCURRENCE',
                'schedules',
                occ.schedule_id,
                {
                    occurrence_id: id,
                    schedule_date: dateStr,
                    room_id: occ.room_id,
                    room_name: occ.room_name,
                    subject_code: occ.subject_code,
                    instructor_id: occ.instructor_id,
                    start_time: occ.start_time,
                    end_time: occ.end_time,
                },
                ip
            );

            await conn.commit();

            await notificationService.createNotification(null, {
                userId: occ.instructor_id,
                title: 'Class Occurrence Removed',
                message: `Your ${occ.subject_code} class at ${occ.room_name} on ${dateStr} (${String(occ.start_time).slice(0, 5)} - ${String(occ.end_time).slice(0, 5)}) was removed.`,
                type: 'schedule_removed',
            });

            return { removed_occurrence_id: id };
        } catch (err) {
            await conn.rollback();
            throw err;
        } finally {
            conn.release();
        }
    }
}

module.exports = new ScheduleService();