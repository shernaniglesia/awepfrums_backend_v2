const EquipmentReservationService = require('../services/equipmentReservation.service');

class EquipmentReservationController {
    // Admin: view all reservations
    async getReservations(req, res) {
        try {
            const result = await EquipmentReservationService.getAllReservations(req.query);
            res.status(200).json({
                success: true,
                data: result.data,
                total: result.total,
            });
        } catch (err) {
            res.status(400).json({ success: false, message: err.message });
        }
    }

    // Instructor & Student: view own reservations
    async getMyReservations(req, res) {
        try {
            const userId = req.user.userId || req.user.id;
            const data = await EquipmentReservationService.getAllReservations({
                ...req.query,
                user_id: userId,
            });
            res.status(200).json({ success: true, data });
        } catch (err) {
            res.status(400).json({ success: false, message: err.message });
        }
    }

    // Instructor & Student: reserve equipment (race-safe inside DB transaction)
    async createReservation(req, res) {
        try {
            const actor = {
                userId: req.user.userId || req.user.id,
                role: req.user.activeRole || req.user.role,
            };
            const result = await EquipmentReservationService.createReservation(req.body, actor, req.ip);
            res.status(201).json(result);
        } catch (err) {
            const status = err.message.startsWith('Conflict:') ? 409 : 400;
            res.status(status).json({ success: false, message: err.message });
        }
    }

    // Admin only: mark as checked_out or returned
    async updateStatusByAdmin(req, res) {
        try {
            const adminId = req.user.userId || req.user.id;
            const result = await EquipmentReservationService.updateStatusByAdmin(
                req.params.id,
                req.body.status,
                adminId,
                req.ip
            );
            res.status(200).json(result);
        } catch (err) {
            const status = err.message.includes('overlaps') ? 409 : 400;
            res.status(status).json({ success: false, message: err.message });
        }
    }

    // Instructor & Student: cancel own reservation
    async cancelReservation(req, res) {
        try {
            const actor = {
                userId: req.user.userId || req.user.id,
                role: req.user.activeRole || req.user.role,
            };
            const result = await EquipmentReservationService.cancelReservation(
                req.params.id,
                actor,
                req.ip
            );
            res.status(200).json(result);
        } catch (err) {
            res.status(400).json({ success: false, message: err.message });
        }
    }
}

module.exports = new EquipmentReservationController();