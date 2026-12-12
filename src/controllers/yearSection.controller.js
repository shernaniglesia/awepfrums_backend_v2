const YearSectionService = require('../services/yearSection.service');

class YearSectionController {
    async getYearSections(req, res, next) {
        try {
            const { includeArchived } = req.query;
            const items = await YearSectionService.getAllYearSections(includeArchived);
            res.status(200).json({ success: true, data: items });
        } catch (err) {
            res.status(400).json({ success: false, message: err.message });
        }
    }

    async createYearSection(req, res, next) {
        try {
            const result = await YearSectionService.createYearSection(req.body, req.user.userId, req.ip);
            res.status(201).json(result);
        } catch (err) {
            res.status(400).json({ success: false, message: err.message });
        }
    }

    async updateYearSection(req, res, next) {
        try {
            const result = await YearSectionService.updateYearSection(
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

module.exports = new YearSectionController();