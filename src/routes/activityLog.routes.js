const express = require('express');
const router = express.Router();
const ActivityLogController = require('../controllers/activityLog.controller');
const { authenticateToken, authorizeRoles } = require('../middleware/auth.middleware');

// Admin-only audit log viewer
router.get('/', authenticateToken, authorizeRoles('admin'), ActivityLogController.getLogs);

module.exports = router;