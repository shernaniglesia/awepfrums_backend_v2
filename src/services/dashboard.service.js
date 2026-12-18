const pool = require('../config/database');

class DashboardService {
    getManilaTodayStr() {
        return new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Manila',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
        }).format(new Date());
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

    async getAdminDashboard() {
        const todayStr = this.getManilaTodayStr();

        const [
            [activeSemRows],
            [[userStats]],
            [[roomStats]],
            [[equipmentStats]],
            [[roomResStats]],
            [[equipResStats]],
            [pendingRoomReservations],
            [todaysSchedules],
            [recentLogs],
        ] = await Promise.all([
            pool.query(
                'SELECT id, semester_name, school_year, start_date, end_date FROM semesters WHERE is_active = 1 AND is_archived = 0 LIMIT 1'
            ),
            pool.query(`
        SELECT
          COUNT(*) AS total,
          SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active,
          SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending,
          SUM(CASE WHEN status = 'restricted' THEN 1 ELSE 0 END) AS restricted
        FROM users
        WHERE status != 'archived'
      `),
            pool.query(`
        SELECT
          COUNT(*) AS total,
          SUM(CASE WHEN status = 'available' THEN 1 ELSE 0 END) AS available,
          SUM(CASE WHEN status = 'maintenance' THEN 1 ELSE 0 END) AS maintenance,
          SUM(CASE WHEN status = 'unavailable' THEN 1 ELSE 0 END) AS unavailable
        FROM rooms
        WHERE is_archived = 0
      `),
            pool.query(`
        SELECT
          COUNT(*) AS total,
          SUM(CASE WHEN status = 'available' THEN 1 ELSE 0 END) AS available,
          SUM(CASE WHEN status = 'in_use' THEN 1 ELSE 0 END) AS in_use,
          SUM(CASE WHEN status = 'maintenance' THEN 1 ELSE 0 END) AS maintenance
        FROM equipments
        WHERE is_archived = 0
      `),
            pool.query(`
        SELECT
          SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending,
          SUM(CASE WHEN status = 'approved' AND reservation_date >= ? THEN 1 ELSE 0 END) AS upcoming_approved
        FROM room_reservations
      `, [todayStr]),
            pool.query(`
        SELECT
          SUM(CASE WHEN status = 'reserved' THEN 1 ELSE 0 END) AS reserved,
          SUM(CASE WHEN status = 'checked_out' THEN 1 ELSE 0 END) AS checked_out
        FROM equipment_reservations
      `),
            pool.query(`
        SELECT
          rr.id,
          rr.reservation_date,
          rr.start_time,
          rr.end_time,
          rr.status,
          r.room_name,
          subj.subject_code,
          ys.section_name,
          CONCAT(u.first_name, ' ', u.last_name) AS instructor_name
        FROM room_reservations rr
        JOIN rooms r ON rr.room_id = r.id
        JOIN subjects subj ON rr.subject_id = subj.id
        JOIN year_sections ys ON rr.section_id = ys.id
        JOIN users u ON rr.instructor_id = u.id
        WHERE rr.status = 'pending'
        ORDER BY rr.reservation_date ASC, rr.start_time ASC
        LIMIT 8
      `),
            pool.query(`
        SELECT
          spd.id AS occurrence_id,
          s.id AS schedule_id,
          s.start_time,
          s.end_time,
          s.delivery_mode,
          r.room_name,
          subj.subject_code,
          ys.section_name,
          CONCAT(u.first_name, ' ', u.last_name) AS instructor_name
        FROM schedule_per_day spd
        JOIN schedules s ON spd.schedule_id = s.id
        JOIN rooms r ON s.room_id = r.id
        JOIN subjects subj ON s.subject_id = subj.id
        JOIN year_sections ys ON s.section_id = ys.id
        JOIN users u ON s.instructor_id = u.id
        WHERE spd.schedule_date = ?
        ORDER BY s.start_time ASC, r.room_name ASC
        LIMIT 12
      `, [todayStr]),
            pool.query(`
        SELECT
          al.id,
          al.role_used,
          al.action,
          al.module,
          al.target_id,
          al.created_at,
          CONCAT(COALESCE(u.first_name, ''), ' ', COALESCE(u.last_name, '')) AS actor_name
        FROM activity_logs al
        LEFT JOIN users u ON al.user_id = u.id
        ORDER BY al.created_at DESC, al.id DESC
        LIMIT 8
      `),
        ]);

        const activeSemester = activeSemRows[0]
            ? {
                ...activeSemRows[0],
                start_date: this.formatDateManila(activeSemRows[0].start_date),
                end_date: this.formatDateManila(activeSemRows[0].end_date),
            }
            : null;

        return {
            today: todayStr,
            activeSemester,
            counts: {
                users: {
                    total: Number(userStats?.total || 0),
                    active: Number(userStats?.active || 0),
                    pending: Number(userStats?.pending || 0),
                    restricted: Number(userStats?.restricted || 0),
                },
                rooms: {
                    total: Number(roomStats?.total || 0),
                    available: Number(roomStats?.available || 0),
                    maintenance: Number(roomStats?.maintenance || 0),
                    unavailable: Number(roomStats?.unavailable || 0),
                },
                equipments: {
                    total: Number(equipmentStats?.total || 0),
                    available: Number(equipmentStats?.available || 0),
                    in_use: Number(equipmentStats?.in_use || 0),
                    maintenance: Number(equipmentStats?.maintenance || 0),
                },
                roomReservations: {
                    pending: Number(roomResStats?.pending || 0),
                    upcomingApproved: Number(roomResStats?.upcoming_approved || 0),
                },
                equipmentReservations: {
                    reserved: Number(equipResStats?.reserved || 0),
                    checkedOut: Number(equipResStats?.checked_out || 0),
                },
            },
            pendingRoomReservations: pendingRoomReservations.map((r) => ({
                ...r,
                reservation_date: this.formatDateManila(r.reservation_date),
            })),
            todaysSchedules,
            recentLogs: recentLogs.map((l) => ({
                ...l,
                actor_name: l.actor_name && l.actor_name.trim() ? l.actor_name.trim() : 'System',
            })),
        };
    }

    async getInstructorDashboard(instructorId) {
        const uid = Number(instructorId);
        const todayStr = this.getManilaTodayStr();

        const [
            [activeSemRows],
            [todaysClasses],
            [upcomingClasses],
            [roomReservations],
            [equipmentReservations],
        ] = await Promise.all([
            pool.query(
                'SELECT id, semester_name, school_year, start_date, end_date FROM semesters WHERE is_active = 1 AND is_archived = 0 LIMIT 1'
            ),
            pool.query(
                `SELECT
          spd.id AS occurrence_id,
          s.id AS schedule_id,
          spd.schedule_date,
          spd.day_of_week,
          s.start_time,
          s.end_time,
          s.delivery_mode,
          r.room_name,
          subj.subject_code,
          subj.subject_description,
          ys.section_name
         FROM schedule_per_day spd
         JOIN schedules s ON spd.schedule_id = s.id
         JOIN rooms r ON s.room_id = r.id
         JOIN subjects subj ON s.subject_id = subj.id
         JOIN year_sections ys ON s.section_id = ys.id
         WHERE s.instructor_id = ?
           AND spd.schedule_date = ?
         ORDER BY s.start_time ASC`,
                [uid, todayStr]
            ),
            pool.query(
                `SELECT
          spd.id AS occurrence_id,
          s.id AS schedule_id,
          spd.schedule_date,
          spd.day_of_week,
          s.start_time,
          s.end_time,
          s.delivery_mode,
          r.room_name,
          subj.subject_code,
          ys.section_name
         FROM schedule_per_day spd
         JOIN schedules s ON spd.schedule_id = s.id
         JOIN rooms r ON s.room_id = r.id
         JOIN subjects subj ON s.subject_id = subj.id
         JOIN year_sections ys ON s.section_id = ys.id
         WHERE s.instructor_id = ?
           AND spd.schedule_date > ?
         ORDER BY spd.schedule_date ASC, s.start_time ASC
         LIMIT 10`,
                [uid, todayStr]
            ),
            pool.query(
                `SELECT
          rr.id,
          rr.reservation_date,
          rr.start_time,
          rr.end_time,
          rr.status,
          r.room_name,
          subj.subject_code,
          ys.section_name
         FROM room_reservations rr
         JOIN rooms r ON rr.room_id = r.id
         JOIN subjects subj ON rr.subject_id = subj.id
         JOIN year_sections ys ON rr.section_id = ys.id
         WHERE rr.instructor_id = ?
         ORDER BY rr.reservation_date DESC, rr.start_time DESC, rr.id DESC
         LIMIT 10`,
                [uid]
            ),
            pool.query(
                `SELECT
          er.id,
          er.reservation_date,
          er.start_time,
          er.end_time,
          er.purpose,
          er.status,
          e.name AS equipment_name,
          e.category AS equipment_category
         FROM equipment_reservations er
         JOIN equipments e ON er.equipment_id = e.id
         WHERE er.user_id = ?
         ORDER BY er.reservation_date DESC, er.start_time DESC, er.id DESC
         LIMIT 10`,
                [uid]
            ),
        ]);

        const activeSemester = activeSemRows[0]
            ? {
                ...activeSemRows[0],
                start_date: this.formatDateManila(activeSemRows[0].start_date),
                end_date: this.formatDateManila(activeSemRows[0].end_date),
            }
            : null;

        const pendingRoomCount = roomReservations.filter((r) => r.status === 'pending').length;
        const approvedRoomCount = roomReservations.filter((r) => r.status === 'approved').length;
        const activeEquipCount = equipmentReservations.filter((e) =>
            ['reserved', 'checked_out'].includes(e.status)
        ).length;

        return {
            today: todayStr,
            activeSemester,
            counts: {
                todaysClasses: todaysClasses.length,
                pendingRoomReservations: pendingRoomCount,
                approvedRoomReservations: approvedRoomCount,
                activeEquipmentReservations: activeEquipCount,
            },
            todaysClasses: todaysClasses.map((c) => ({
                ...c,
                schedule_date: this.formatDateManila(c.schedule_date),
            })),
            upcomingClasses: upcomingClasses.map((c) => ({
                ...c,
                schedule_date: this.formatDateManila(c.schedule_date),
            })),
            roomReservations: roomReservations.map((r) => ({
                ...r,
                reservation_date: this.formatDateManila(r.reservation_date),
            })),
            equipmentReservations: equipmentReservations.map((e) => ({
                ...e,
                reservation_date: this.formatDateManila(e.reservation_date),
            })),
        };
    }

    async getStudentDashboard(studentId) {
        const uid = Number(studentId);
        const todayStr = this.getManilaTodayStr();

        const [
            [activeSemRows],
            [[roomStats]],
            [[equipmentStats]],
            [todaysClasses],
            [myEquipmentReservations],
        ] = await Promise.all([
            pool.query(
                'SELECT id, semester_name, school_year, start_date, end_date FROM semesters WHERE is_active = 1 AND is_archived = 0 LIMIT 1'
            ),
            pool.query(`
        SELECT
          COUNT(*) AS total,
          SUM(CASE WHEN status = 'available' THEN 1 ELSE 0 END) AS available
        FROM rooms
        WHERE is_archived = 0
      `),
            pool.query(`
        SELECT
          COUNT(*) AS total,
          SUM(CASE WHEN status = 'available' THEN 1 ELSE 0 END) AS available
        FROM equipments
        WHERE is_archived = 0
      `),
            pool.query(
                `SELECT
          spd.id AS occurrence_id,
          spd.schedule_date,
          spd.day_of_week,
          s.start_time,
          s.end_time,
          s.delivery_mode,
          r.room_name,
          subj.subject_code,
          subj.subject_description,
          ys.section_name,
          CONCAT(u.first_name, ' ', u.last_name) AS instructor_name
         FROM schedule_per_day spd
         JOIN schedules s ON spd.schedule_id = s.id
         JOIN rooms r ON s.room_id = r.id
         JOIN subjects subj ON s.subject_id = subj.id
         JOIN year_sections ys ON s.section_id = ys.id
         JOIN users u ON s.instructor_id = u.id
         WHERE spd.schedule_date = ?
         ORDER BY s.start_time ASC, ys.section_name ASC`,
                [todayStr]
            ),
            pool.query(
                `SELECT
          er.id,
          er.reservation_date,
          er.start_time,
          er.end_time,
          er.purpose,
          er.status,
          e.name AS equipment_name,
          e.category AS equipment_category
         FROM equipment_reservations er
         JOIN equipments e ON er.equipment_id = e.id
         WHERE er.user_id = ?
         ORDER BY er.reservation_date DESC, er.start_time DESC, er.id DESC
         LIMIT 10`,
                [uid]
            ),
        ]);

        const activeSemester = activeSemRows[0]
            ? {
                ...activeSemRows[0],
                start_date: this.formatDateManila(activeSemRows[0].start_date),
                end_date: this.formatDateManila(activeSemRows[0].end_date),
            }
            : null;

        const activeEquipCount = myEquipmentReservations.filter((e) =>
            ['reserved', 'checked_out'].includes(e.status)
        ).length;

        return {
            today: todayStr,
            activeSemester,
            counts: {
                todaysClasses: todaysClasses.length,
                availableRooms: Number(roomStats?.available || 0),
                totalRooms: Number(roomStats?.total || 0),
                availableEquipments: Number(equipmentStats?.available || 0),
                totalEquipments: Number(equipmentStats?.total || 0),
                activeEquipmentReservations: activeEquipCount,
            },
            todaysClasses: todaysClasses.map((c) => ({
                ...c,
                schedule_date: this.formatDateManila(c.schedule_date),
            })),
            myEquipmentReservations: myEquipmentReservations.map((e) => ({
                ...e,
                reservation_date: this.formatDateManila(e.reservation_date),
            })),
        };
    }
}

module.exports = new DashboardService();