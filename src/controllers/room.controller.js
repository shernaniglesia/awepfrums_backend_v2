const RoomService = require('../services/room.service');

class RoomController {
    async getRooms(req, res, next) {
        try {
            const { includeArchived } = req.query;
            const rooms = await RoomService.getAllRooms(includeArchived);
            res.status(200).json({ success: true, data: rooms });
        } catch (err) {
            res.status(400).json({ success: false, message: err.message });
        }
    }

    async createRoom(req, res, next) {
        try {
            const result = await RoomService.createRoom(req.body);
            res.status(201).json({ success: true, ...result });
        } catch (err) {
            res.status(400).json({ success: false, message: err.message });
        }
    }

    async updateRoom(req, res, next) {
        try {
            const roomId = req.params.id;
            const result = await RoomService.updateRoom(roomId, req.body);
            res.status(200).json({ success: true, ...result });
        } catch (err) {
            res.status(400).json({ success: false, message: err.message });
        }
    }
}

module.exports = new RoomController();