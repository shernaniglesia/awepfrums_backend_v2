const ScheduleService = require('../services/schedule.service');

class ScheduleController {
    mapErrorStatus(err) {
        const msg = err?.message || '';
        if (msg === 'OCCURRENCE_NOT_FOUND' || msg === 'SCHEDULE_NOT_FOUND') {
            return { status: 404, message: 'Requested schedule record was not found.' };
        }
        if (msg.startsWith('SCHEDULE_OVERLAP:')) {
            const dateStr = msg.split(':')[1];
            return {
                status: 409,
                message: `Conflict: Another class schedule already occupies this room on ${dateStr} during this time.`,
            };
        }
        if (msg.startsWith('INSTRUCTOR_CONFLICT:')) {
            const dateStr = msg.split(':')[1];
            return {
                status: 409,
                message: `Conflict: The instructor already has another class scheduled on ${dateStr} during this time.`,
            };
        }
        if (msg.startsWith('SECTION_CONFLICT:')) {
            const dateStr = msg.split(':')[1];
            return {
                status: 409,
                message: `Conflict: This year & section already has a class scheduled on ${dateStr} during this time.`,
            };
        }
        if (msg.startsWith('RESERVATION_CONFLICT:')) {
            const dateStr = msg.split(':')[1];
            return {
                status: 409,
                message: `Conflict: An approved room reservation already occupies this room on ${dateStr} during this time.`,
            };
        }
        if (msg.startsWith('ROOM_STATUS_')) {
            const st = msg.replace('ROOM_STATUS_', '').toLowerCase();
            return { status: 400, message: `Selected room is currently ${st}.` };
        }

        const badRequestMap = {
            INVALID_TIME_RANGE: 'End time must be later than start time.',
            INVALID_DAYS_PAYLOAD: 'One or more provided days of the week are invalid.',
            INVALID_SEMESTER_ID: 'Selected semester does not exist or is archived.',
            SEMESTER_NOT_ACTIVE: 'Schedules can only be created under the active semester.',
            SEMESTER_DATES_INVALID: 'Selected semester has invalid start or end dates.',
            DATE_OUTSIDE_SEMESTER: 'Target date falls outside the selected semester date range.',
            NO_OCCURRENCES_GENERATED: 'No schedule dates matched the selected days within the semester.',
            ROOM_NOT_AVAILABLE: 'Selected room is invalid or archived.',
            INVALID_INSTRUCTOR_ID: 'Selected instructor does not exist.',
            INSTRUCTOR_NOT_ACTIVE: 'Selected instructor account is not active.',
            INVALID_SUBJECT_ID: 'Selected subject does not exist or is archived.',
            INVALID_SECTION_ID: 'Selected year & section does not exist or is archived.',
            NO_IDS_PROVIDED: 'No schedule IDs provided.',
        };

        if (badRequestMap[msg]) {
            return { status: 400, message: badRequestMap[msg] };
        }

        return null;
    }

    getActor(req) {
        return {
            userId: req.user?.userId || req.user?.id || null,
            role: req.user?.activeRole || req.user?.role || 'admin',
        };
    }

    async createSchedule(req, res) {
        try {
            const result = await ScheduleService.createSchedule(req.body, this.getActor(req), req.ip);
            return res.status(201).json({
                success: true,
                message: 'Schedule created successfully.',
                ...result,
            });
        } catch (err) {
            const mapped = this.mapErrorStatus(err);
            if (mapped) {
                return res.status(mapped.status).json({ success: false, message: mapped.message });
            }
            console.error('[ScheduleController.createSchedule]', err);
            return res.status(500).json({ success: false, message: 'Server error creating schedule.' });
        }
    }

    async addSingleDateSchedule(req, res) {
        try {
            const result = await ScheduleService.createSingleDateSchedule(
                req.body,
                this.getActor(req),
                req.ip
            );
            return res.status(201).json({
                success: true,
                message: 'Single-date schedule created successfully.',
                ...result,
            });
        } catch (err) {
            const mapped = this.mapErrorStatus(err);
            if (mapped) {
                return res.status(mapped.status).json({ success: false, message: mapped.message });
            }
            console.error('[ScheduleController.addSingleDateSchedule]', err);
            return res
                .status(500)
                .json({ success: false, message: 'Server error creating single-date schedule.' });
        }
    }

    async getScheduleByRoom(req, res) {
        try {
            const { roomId } = req.params;
            const { semesterId } = req.query;
            const schedules = await ScheduleService.getScheduleByRoom(roomId, semesterId || null);
            return res.status(200).json({ success: true, data: schedules });
        } catch (err) {
            const mapped = this.mapErrorStatus(err);
            if (mapped) {
                return res.status(mapped.status).json({ success: false, message: mapped.message });
            }
            console.error('[ScheduleController.getScheduleByRoom]', err);
            return res
                .status(500)
                .json({ success: false, message: 'Server error fetching room schedules.' });
        }
    }

    async getRoomTimetable(req, res) {
        try {
            const { roomId } = req.params;
            const { weekStart, weekEnd } = req.query;
            const data = await ScheduleService.getRoomTimetable(roomId, weekStart, weekEnd);
            return res.status(200).json({ success: true, data });
        } catch (err) {
            if (err.message === 'NO_ACTIVE_SEMESTER') {
                return res.status(400).json({ success: false, message: 'No active semester found.' });
            }
            console.error('[ScheduleController.getRoomTimetable]', err);
            return res
                .status(500)
                .json({ success: false, message: 'Server error fetching room timetable.' });
        }
    }

    async getAllSchedules(req, res) {
        try {
            const result = await ScheduleService.getAllSchedules(req.query);
            return res.status(200).json({
                success: true,
                data: result.data,
                total: result.total,
            });
        } catch (err) {
            if (err.message === 'NO_ACTIVE_SEMESTER') {
                return res.status(400).json({ success: false, message: 'No active semester found.' });
            }
            console.error('[ScheduleController.getAllSchedules]', err);
            return res.status(500).json({ success: false, message: 'Server error fetching schedules.' });
        }
    }

    async updateSchedule(req, res) {
        try {
            const result = await ScheduleService.updateSchedule(
                req.params.id,
                req.body,
                this.getActor(req),
                req.ip
            );
            return res.status(200).json({
                success: true,
                message: 'Schedule updated successfully.',
                ...result,
            });
        } catch (err) {
            const mapped = this.mapErrorStatus(err);
            if (mapped) {
                return res.status(mapped.status).json({ success: false, message: mapped.message });
            }
            console.error('[ScheduleController.updateSchedule]', err);
            return res.status(500).json({ success: false, message: 'Server error updating schedule.' });
        }
    }

    async updateScheduleTime(req, res) {
        try {
            const updated = await ScheduleService.updateScheduleTime(
                req.body,
                this.getActor(req),
                req.ip
            );
            return res.status(200).json({
                success: true,
                message: 'Schedule occurrence updated successfully.',
                data: updated,
            });
        } catch (err) {
            const mapped = this.mapErrorStatus(err);
            if (mapped) {
                return res.status(mapped.status).json({ success: false, message: mapped.message });
            }
            console.error('[ScheduleController.updateScheduleTime]', err);
            return res
                .status(500)
                .json({ success: false, message: 'Server error updating schedule occurrence.' });
        }
    }

    async deleteSchedules(req, res) {
        try {
            const result = await ScheduleService.deleteSchedules(
                req.query.ids,
                this.getActor(req),
                req.ip
            );
            return res.status(200).json({
                success: true,
                message: 'Selected schedules deleted successfully.',
                ...result,
            });
        } catch (err) {
            const mapped = this.mapErrorStatus(err);
            if (mapped) {
                return res.status(mapped.status).json({ success: false, message: mapped.message });
            }
            console.error('[ScheduleController.deleteSchedules]', err);
            return res.status(500).json({ success: false, message: 'Server error deleting schedules.' });
        }
    }

    async deleteSpecificSched(req, res) {
        try {
            const result = await ScheduleService.deleteSpecificOccurrence(
                req.params.id,
                this.getActor(req),
                req.ip
            );
            return res.status(200).json({
                success: true,
                message: 'Schedule occurrence removed successfully.',
                ...result,
            });
        } catch (err) {
            const mapped = this.mapErrorStatus(err);
            if (mapped) {
                return res.status(mapped.status).json({ success: false, message: mapped.message });
            }
            console.error('[ScheduleController.deleteSpecificSched]', err);
            return res
                .status(500)
                .json({ success: false, message: 'Server error removing schedule occurrence.' });
        }
    }
}

module.exports = new ScheduleController();