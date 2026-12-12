const ScheduleChangeRequestService = require('../services/scheduleChangeRequest.service');

class ScheduleChangeRequestController {
    getActor(req) {
        return {
            userId: req.user?.userId || req.user?.id,
            role: req.user?.activeRole || req.user?.role || 'instructor',
        };
    }

    async getMyRequests(req, res) {
        try {
            const actor = this.getActor(req);
            const data = await ScheduleChangeRequestService.getMyRequests(actor.userId);
            return res.status(200).json({ success: true, data });
        } catch (err) {
            return res.status(400).json({ success: false, message: err.message });
        }
    }

    async createRequest(req, res) {
        try {
            const actor = this.getActor(req);
            const result = await ScheduleChangeRequestService.createRequest(req.body, actor, req.ip);
            return res.status(201).json(result);
        } catch (err) {
            const status = err.message.toLowerCase().includes('already have a pending') ? 409 : 400;
            return res.status(status).json({ success: false, message: err.message });
        }
    }

    async reviewRequest(req, res) {
        try {
            const actor = this.getActor(req);
            const result = await ScheduleChangeRequestService.reviewRequest(
                req.params.id,
                req.body,
                actor,
                req.ip
            );
            return res.status(200).json(result);
        } catch (err) {
            const status = err.message.startsWith('Conflict:') ? 409 : 400;
            return res.status(status).json({ success: false, message: err.message });
        }
    }

    async cancelRequest(req, res) {
        try {
            const actor = this.getActor(req);
            const result = await ScheduleChangeRequestService.cancelRequest(
                req.params.id,
                actor,
                req.ip
            );
            return res.status(200).json(result);
        } catch (err) {
            return res.status(400).json({ success: false, message: err.message });
        }
    }
}

module.exports = new ScheduleChangeRequestController();