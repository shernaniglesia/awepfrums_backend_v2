// const jwt = require('jsonwebtoken');
// const NotificationService = require('../services/notification.service');

// class NotificationController {
//     /**
//      * GET /api/notifications/stream?token=<jwt>
//      * Opens a long-lived Server-Sent Events stream for the authenticated user.
//      */
//     async stream(req, res) {
//         const authHeader = req.headers.authorization;
//         const bearerToken =
//             authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
//         const token = req.query.token || bearerToken;

//         if (!token) {
//             return res.status(401).json({ success: false, message: 'Authentication token required.' });
//         }

//         let decoded;
//         try {
//             decoded = jwt.verify(token, process.env.JWT_SECRET);
//         } catch (_) {
//             return res.status(401).json({ success: false, message: 'Invalid or expired token.' });
//         }

//         const userId = decoded.userId || decoded.id || decoded.sub;
//         if (!userId) {
//             return res.status(401).json({ success: false, message: 'Invalid token payload.' });
//         }

//         res.setHeader('Content-Type', 'text/event-stream');
//         res.setHeader('Cache-Control', 'no-cache, no-transform');
//         res.setHeader('Connection', 'keep-alive');
//         res.setHeader('X-Accel-Buffering', 'no');
//         if (typeof res.flushHeaders === 'function') {
//             res.flushHeaders();
//         }

//         res.write(`event: connected\ndata: ${JSON.stringify({ userId, timestamp: new Date().toISOString() })}\n\n`);
//         NotificationService.addClient(userId, res);

//         req.on('close', () => {
//             NotificationService.removeClient(userId, res);
//             res.end();
//         });
//     }

//     async list(req, res) {
//         try {
//             const userId = req.user.userId || req.user.id;
//             const result = await NotificationService.getUserNotifications(userId, req.query);
//             res.status(200).json({ success: true, ...result });
//         } catch (err) {
//             res.status(400).json({ success: false, message: err.message });
//         }
//     }

//     async markRead(req, res) {
//         try {
//             const userId = req.user.userId || req.user.id;
//             const result = await NotificationService.markAsRead(req.params.id, userId);
//             res.status(200).json(result);
//         } catch (err) {
//             res.status(400).json({ success: false, message: err.message });
//         }
//     }

//     async markAllRead(req, res) {
//         try {
//             const userId = req.user.userId || req.user.id;
//             const result = await NotificationService.markAllAsRead(userId);
//             res.status(200).json(result);
//         } catch (err) {
//             res.status(400).json({ success: false, message: err.message });
//         }
//     }
// }

// module.exports = new NotificationController();

// const NotificationService = require('../services/notification.service');

// class NotificationController {
//     async list(req, res) {
//         try {
//             const userId = req.user.userId || req.user.id;
//             const result = await NotificationService.getUserNotifications(userId, req.query);
//             res.status(200).json({
//                 success: true,
//                 data: result.notifications,
//                 unreadCount: result.unreadCount,
//             });
//         } catch (err) {
//             res.status(400).json({ success: false, message: err.message });
//         }
//     }

//     async markRead(req, res) {
//         try {
//             const userId = req.user.userId || req.user.id;
//             const result = await NotificationService.markAsRead(req.params.id, userId);
//             res.status(200).json(result);
//         } catch (err) {
//             res.status(400).json({ success: false, message: err.message });
//         }
//     }

//     async markAllRead(req, res) {
//         try {
//             const userId = req.user.userId || req.user.id;
//             const roleUsed = req.user.activeRole || req.user.role || 'admin';
//             const result = await NotificationService.markAllAsRead(userId, roleUsed, req.ip);
//             res.status(200).json(result);
//         } catch (err) {
//             res.status(400).json({ success: false, message: err.message });
//         }
//     }

//     async remove(req, res) {
//         try {
//             const userId = req.user.userId || req.user.id;
//             const result = await NotificationService.deleteNotification(req.params.id, userId);
//             res.status(200).json(result);
//         } catch (err) {
//             res.status(400).json({ success: false, message: err.message });
//         }
//     }
// }

// module.exports = new NotificationController();

const jwt = require('jsonwebtoken');
const env = require('../config/env');
const NotificationService = require('../services/notification.service');

class NotificationController {
    /**
     * GET /api/notifications/stream?token=<jwt>
     * Opens a long-lived Server-Sent Events stream for the authenticated user.
     */
    async stream(req, res) {
        const authHeader = req.headers.authorization;
        const bearerToken =
            authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
        const token = req.query.token || bearerToken;

        if (!token) {
            return res.status(401).json({ success: false, message: 'Authentication token required.' });
        }

        const secret = env.JWT_ACCESS_SECRET || process.env.JWT_SECRET;
        let decoded;
        try {
            decoded = jwt.verify(token, secret);
        } catch (_) {
            return res.status(401).json({ success: false, message: 'Invalid or expired token.' });
        }

        const userId = decoded.userId || decoded.id || decoded.sub;
        if (!userId) {
            return res.status(401).json({ success: false, message: 'Invalid token payload.' });
        }

        res.setHeader('Content-Type', 'text/event-stream');
        res.setHeader('Cache-Control', 'no-cache, no-transform');
        res.setHeader('Connection', 'keep-alive');
        res.setHeader('X-Accel-Buffering', 'no');
        if (typeof res.flushHeaders === 'function') {
            res.flushHeaders();
        }

        res.write(
            `event: connected\ndata: ${JSON.stringify({ userId, timestamp: new Date().toISOString() })}\n\n`
        );
        NotificationService.addClient(userId, res);

        req.on('close', () => {
            NotificationService.removeClient(userId, res);
            res.end();
        });
    }

    async list(req, res) {
        try {
            const userId = req.user.userId || req.user.id;
            const result = await NotificationService.getUserNotifications(userId, req.query);
            res.status(200).json({
                success: true,
                data: result.notifications,
                unreadCount: result.unreadCount,
            });
        } catch (err) {
            res.status(400).json({ success: false, message: err.message });
        }
    }

    async markRead(req, res) {
        try {
            const userId = req.user.userId || req.user.id;
            const result = await NotificationService.markAsRead(req.params.id, userId);
            res.status(200).json(result);
        } catch (err) {
            res.status(400).json({ success: false, message: err.message });
        }
    }

    async markAllRead(req, res) {
        try {
            const userId = req.user.userId || req.user.id;
            const roleUsed = req.user.activeRole || req.user.role || 'admin';
            const result = await NotificationService.markAllAsRead(userId, roleUsed, req.ip);
            res.status(200).json(result);
        } catch (err) {
            res.status(400).json({ success: false, message: err.message });
        }
    }

    async remove(req, res) {
        try {
            const userId = req.user.userId || req.user.id;
            const result = await NotificationService.deleteNotification(req.params.id, userId);
            res.status(200).json(result);
        } catch (err) {
            res.status(400).json({ success: false, message: err.message });
        }
    }
}

module.exports = new NotificationController();