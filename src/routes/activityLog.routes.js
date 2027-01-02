const express = require('express');
const router = express.Router();
const ActivityLogController = require('../controllers/activityLog.controller');
const { authenticateToken, authorizeRoles } = require('../middleware/auth.middleware');

// Authenticated user's own activity logs
router.get('/my', authenticateToken, ActivityLogController.getMyLogs);

// Admin-only audit log viewer
router.get('/', authenticateToken, authorizeRoles('admin'), ActivityLogController.getLogs);

module.exports = router;
