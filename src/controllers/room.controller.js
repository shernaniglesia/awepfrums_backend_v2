const RoomService = require('../services/room.service');

class RoomController {
    async getRooms(req, res) {
        try {
            const result = await RoomService.getAllRooms(req.query);
            res.status(200).json({
                success: true,
                data: result.data,
                total: result.total,
            });
        } catch (err) {
            res.status(400).json({ success: false, message: err.message });
        }
    }

    async createRoom(req, res, next) {
        try {
            const adminUserId = req.user.userId;
            const result = await RoomService.createRoom(req.body, adminUserId);
            res.status(201).json({ success: true, ...result });
        } catch (err) {
            res.status(400).json({ success: false, message: err.message });
        }
    }

    async updateRoom(req, res, next) {
        try {
            const roomId = req.params.id;
            const adminUserId = req.user.userId;
            const result = await RoomService.updateRoom(roomId, req.body, adminUserId);
            res.status(200).json({ success: true, ...result });
        } catch (err) {
            res.status(400).json({ success: false, message: err.message });
        }
    }
}

module.exports = new RoomController();