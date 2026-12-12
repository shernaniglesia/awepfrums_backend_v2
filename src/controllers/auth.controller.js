const AuthService = require('../services/auth.service');

class AuthController {
    async signup(req, res, next) {
        try {
            const result = await AuthService.signup(req.body, req.ip);
            res.status(201).json({ success: true, ...result });
        } catch (err) {
            res.status(400).json({ success: false, message: err.message });
        }
    }

    async verifyOtp(req, res, next) {
        try {
            const { email, code, purpose } = req.body;
            const result = await AuthService.verifyOtp(email, code, purpose, req.ip);
            res.status(200).json(result);
        } catch (err) {
            res.status(400).json({ success: false, message: err.message });
        }
    }

    async resendOtp(req, res, next) {
        try {
            const { email, purpose } = req.body;
            const result = await AuthService.resendOtp(email, purpose, req.ip);
            res.status(200).json(result);
        } catch (err) {
            res.status(400).json({ success: false, message: err.message });
        }
    }

    async login(req, res, next) {
        try {
            const { email, password } = req.body;
            const result = await AuthService.login(email, password, req.ip);
            res.status(200).json({ success: true, ...result });
        } catch (err) {
            res.status(err.statusCode || 401).json({
                success: false,
                message: err.message,
                ...(err.requiresVerification && {
                    requiresVerification: true,
                    email: err.email,
                }),
            });
        }
    }

    async selectRole(req, res, next) {
        try {
            const { selection_token, role } = req.body;
            const result = await AuthService.selectRole(selection_token, role, req.ip);
            res.status(200).json({ success: true, ...result });
        } catch (err) {
            res.status(400).json({ success: false, message: err.message });
        }
    }

    async refreshToken(req, res, next) {
        try {
            const { refresh_token } = req.body;
            const result = await AuthService.refreshAccessToken(refresh_token, req.ip);
            res.status(200).json(result);
        } catch (err) {
            res.status(401).json({ success: false, message: err.message });
        }
    }

    async forgotPassword(req, res, next) {
        try {
            const { email } = req.body;
            const result = await AuthService.forgotPassword(email, req.ip);
            res.status(200).json({ success: true, ...result });
        } catch (err) {
            res.status(400).json({ success: false, message: err.message });
        }
    }

    async resetPassword(req, res, next) {
        try {
            const { email, code, new_password } = req.body;
            const result = await AuthService.resetPassword(email, code, new_password, req.ip);
            res.status(200).json(result);
        } catch (err) {
            res.status(400).json({ success: false, message: err.message });
        }
    }

    async logout(req, res, next) {
        try {
            const { refresh_token } = req.body;
            const result = await AuthService.logout(refresh_token, req.user.userId);
            res.status(200).json(result);
        } catch (err) {
            res.status(400).json({ success: false, message: err.message });
        }
    }

    async changePassword(req, res) {
        try {
            const userId = req.user.userId || req.user.id;
            const roleUsed = req.user.activeRole || req.user.role || 'admin';
            const result = await AuthService.changePassword(userId, req.body, roleUsed, req.ip);
            res.status(200).json(result);
        } catch (err) {
            res.status(400).json({ success: false, message: err.message });
        }
    }

    async getProfile(req, res) {
        try {
            const userId = req.user.userId || req.user.id;
            const activeRole = req.user.activeRole || req.user.role || 'admin';
            const data = await AuthService.getProfile(userId, activeRole);
            res.status(200).json({ success: true, data });
        } catch (err) {
            res.status(400).json({ success: false, message: err.message });
        }
    }

    async updateProfile(req, res) {
        try {
            const userId = req.user.userId || req.user.id;
            const activeRole = req.user.activeRole || req.user.role || 'admin';
            const result = await AuthService.updateProfile(userId, req.body, activeRole, req.ip);
            res.status(200).json(result);
        } catch (err) {
            res.status(400).json({ success: false, message: err.message });
        }
    }
}

module.exports = new AuthController();