const DashboardService = require('../services/dashboard.service');

class DashboardController {
    async getAdminDashboard(req, res) {
        try {
            const data = await DashboardService.getAdminDashboard();
            res.status(200).json({ success: true, data });
        } catch (err) {
            console.error('[DashboardController.getAdminDashboard]', err);
            res.status(500).json({ success: false, message: 'Failed to load admin dashboard.' });
        }
    }

    async getInstructorDashboard(req, res) {
        try {
            const instructorId = req.user.userId || req.user.id;
            const data = await DashboardService.getInstructorDashboard(instructorId);
            res.status(200).json({ success: true, data });
        } catch (err) {
            console.error('[DashboardController.getInstructorDashboard]', err);
            res.status(500).json({ success: false, message: 'Failed to load instructor dashboard.' });
        }
    }

    async getStudentDashboard(req, res) {
        try {
            const studentId = req.user.userId || req.user.id;
            const data = await DashboardService.getStudentDashboard(studentId);
            res.status(200).json({ success: true, data });
        } catch (err) {
            console.error('[DashboardController.getStudentDashboard]', err);
            res.status(500).json({ success: false, message: 'Failed to load student dashboard.' });
        }
    }
}

module.exports = new DashboardController();