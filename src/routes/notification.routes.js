// const express = require('express');
// const router = express.Router();
// const NotificationController = require('../controllers/notification.controller');
// const { authenticateToken } = require('../middleware/auth.middleware');

// // SSE stream endpoint (authenticates token from query or header)
// router.get('/stream', NotificationController.stream);

// // REST endpoints for fetching and updating read status
// router.get('/', authenticateToken, NotificationController.list);
// router.patch('/:id/read', authenticateToken, NotificationController.markRead);
// router.patch('/read-all', authenticateToken, NotificationController.markAllRead);

// module.exports = router;

// const express = require('express');
// const router = express.Router();
// const NotificationController = require('../controllers/notification.controller');
// const { authenticateToken } = require('../middleware/auth.middleware');

// router.get('/', authenticateToken, NotificationController.list);
// router.patch('/read-all', authenticateToken, NotificationController.markAllRead);
// router.patch('/:id/read', authenticateToken, NotificationController.markRead);
// router.delete('/:id', authenticateToken, NotificationController.remove);

// module.exports = router;

const express = require('express');
const router = express.Router();
const NotificationController = require('../controllers/notification.controller');
const { authenticateToken } = require('../middleware/auth.middleware');

// SSE stream endpoint (authenticates token from query or header)
router.get('/stream', (req, res) => NotificationController.stream(req, res));

// REST endpoints for fetching, marking read, and deleting notifications
router.get('/', authenticateToken, (req, res) => NotificationController.list(req, res));
router.patch('/read-all', authenticateToken, (req, res) => NotificationController.markAllRead(req, res));
router.patch('/:id/read', authenticateToken, (req, res) => NotificationController.markRead(req, res));
router.delete('/:id', authenticateToken, (req, res) => NotificationController.remove(req, res));

module.exports = router;