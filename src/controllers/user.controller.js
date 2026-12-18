const UserService = require('../services/user.service');

class UserController {
    async getUsers(req, res, next) {
        try {
            const result = await UserService.getAllUsers(req.query);
            res.status(200).json({ success: true, ...result });
        } catch (err) {
            res.status(400).json({ success: false, message: err.message });
        }
    }

    async createUser(req, res, next) {
        try {
            const adminUserId = req.user.userId;
            const result = await UserService.createUser(req.body, adminUserId);
            res.status(201).json({ success: true, ...result });
        } catch (err) {
            res.status(400).json({ success: false, message: err.message });
        }
    }

    async updateUser(req, res, next) {
        try {
            const userId = req.params.id;
            const adminUserId = req.user.userId;
            const result = await UserService.updateUser(userId, req.body, adminUserId);
            res.status(200).json({ success: true, ...result });
        } catch (err) {
            res.status(400).json({ success: false, message: err.message });
        }
    }
}

module.exports = new UserController();