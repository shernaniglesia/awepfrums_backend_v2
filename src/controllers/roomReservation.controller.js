const RoomReservationService = require('../services/roomReservation.service');

class RoomReservationController {
    // Admin: list all reservations
    async getReservations(req, res) {
        try {
            const result = await RoomReservationService.getAllReservations(req.query);
            res.status(200).json({
                success: true,
                data: result.data,
                total: result.total,
            });
        } catch (err) {
            res.status(400).json({ success: false, message: err.message });
        }
    }

    // Instructor: list own reservations
    async getMyReservations(req, res) {
        try {
            const instructorId = req.user.userId || req.user.id;
            const data = await RoomReservationService.getAllReservations({
                ...req.query,
                instructor_id: instructorId,
            });
            res.status(200).json({ success: true, data });
        } catch (err) {
            res.status(400).json({ success: false, message: err.message });
        }
    }

    // Instructor only: create reservation
    async createReservation(req, res) {
        try {
            const actor = {
                userId: req.user.userId || req.user.id,
                role: req.user.activeRole || req.user.role,
            };
            const result = await RoomReservationService.createReservation(req.body, actor, req.ip);
            res.status(201).json(result);
        } catch (err) {
            res.status(400).json({ success: false, message: err.message });
        }
    }

    // Admin only: approve or reject pending reservation
    async reviewReservation(req, res) {
        try {
            const adminId = req.user.userId || req.user.id;
            const result = await RoomReservationService.reviewReservation(
                req.params.id,
                req.body,
                adminId,
                req.ip
            );
            res.status(200).json(result);
        } catch (err) {
            res.status(400).json({ success: false, message: err.message });
        }
    }

    // Instructor only: cancel own reservation
    async cancelReservation(req, res) {
        try {
            const instructorId = req.user.userId || req.user.id;
            const result = await RoomReservationService.cancelReservation(
                req.params.id,
                instructorId,
                req.ip
            );
            res.status(200).json(result);
        } catch (err) {
            res.status(400).json({ success: false, message: err.message });
        }
    }
}

module.exports = new RoomReservationController();