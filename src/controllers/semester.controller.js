const SemesterService = require('../services/semester.service');

class SemesterController {
    async getSemesters(req, res, next) {
        try {
            const result = await SemesterService.getAllSemesters(req.query);
            res.status(200).json({
                success: true,
                data: result.data,
                total: result.total,
            });
        } catch (err) {
            res.status(400).json({ success: false, message: err.message });
        }
    }

    async createSemester(req, res, next) {
        try {
            const result = await SemesterService.createSemester(req.body, req.user.userId, req.ip);
            res.status(201).json(result);
        } catch (err) {
            res.status(400).json({ success: false, message: err.message });
        }
    }

    async updateSemester(req, res, next) {
        try {
            const result = await SemesterService.updateSemester(
                req.params.id,
                req.body,
                req.user.userId,
                req.ip
            );
            res.status(200).json(result);
        } catch (err) {
            res.status(400).json({ success: false, message: err.message });
        }
    }

    async getActiveSemester(req, res, next) {
        try {
            const semesters = await SemesterService.getActiveSemester();
            res.status(200).json({ success: true, data: semesters });
        } catch (err) {
            res.status(400).json({ success: false, message: err.message });
        }
    }
}

module.exports = new SemesterController();