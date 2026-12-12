const SubjectService = require('../services/subject.service');

class SubjectController {
    async getSubjects(req, res, next) {
        try {
            const { includeArchived } = req.query;
            const subjects = await SubjectService.getAllSubjects(includeArchived);
            res.status(200).json({ success: true, data: subjects });
        } catch (err) {
            res.status(400).json({ success: false, message: err.message });
        }
    }

    async createSubject(req, res, next) {
        try {
            const result = await SubjectService.createSubject(req.body, req.user.userId, req.ip);
            res.status(201).json(result);
        } catch (err) {
            res.status(400).json({ success: false, message: err.message });
        }
    }

    async updateSubject(req, res, next) {
        try {
            const result = await SubjectService.updateSubject(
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
}

module.exports = new SubjectController();