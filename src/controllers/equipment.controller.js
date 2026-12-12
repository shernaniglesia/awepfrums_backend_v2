const EquipmentService = require('../services/equipment.service');

class EquipmentController {
    async getEquipment(req, res, next) {
        try {
            const { includeArchived } = req.query;
            const items = await EquipmentService.getAllEquipment(includeArchived);
            res.status(200).json({ success: true, data: items });
        } catch (err) {
            res.status(400).json({ success: false, message: err.message });
        }
    }

    async createEquipment(req, res, next) {
        try {
            const adminUserId = req.user.userId;
            const result = await EquipmentService.createEquipment(req.body, adminUserId, req.ip);
            res.status(201).json(result);
        } catch (err) {
            res.status(400).json({ success: false, message: err.message });
        }
    }

    async updateEquipment(req, res, next) {
        try {
            const equipmentId = req.params.id;
            const adminUserId = req.user.userId;
            const result = await EquipmentService.updateEquipment(equipmentId, req.body, adminUserId, req.ip);
            res.status(200).json(result);
        } catch (err) {
            res.status(400).json({ success: false, message: err.message });
        }
    }
}

module.exports = new EquipmentController();