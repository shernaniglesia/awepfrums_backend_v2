const ActivityLogService = require('../services/activityLog.service');

class ActivityLogController {
    async getLogs(req, res) {
        try {
            const result = await ActivityLogService.getLogs(req.query);
            res.status(200).json({ success: true, ...result });
        } catch (err) {
            res.status(400).json({ success: false, message: err.message });
        }
    }

    async getMyLogs(req, res) {
        try {
            const userId = req.user?.id ?? req.user?.userId;
            if (!userId) {
                return res.status(401).json({ success: false, message: 'Unauthorized.' });
            }

            const result = await ActivityLogService.getMyLogs(userId, req.query);
            res.status(200).json({ success: true, ...result });
        } catch (err) {
            res.status(400).json({ success: false, message: err.message });
        }
    }
}

module.exports = new ActivityLogController();
