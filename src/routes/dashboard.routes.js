const express = require('express');
const router = express.Router();
const DashboardController = require('../controllers/dashboard.controller');
const { authenticateToken, authorizeRoles } = require('../middleware/auth.middleware');

router.get(
    '/admin',
    authenticateToken,
    authorizeRoles('admin'),
    DashboardController.getAdminDashboard
);

router.get(
    '/instructor',
    authenticateToken,
    authorizeRoles('instructor'),
    DashboardController.getInstructorDashboard
);

router.get(
    '/student',
    authenticateToken,
    authorizeRoles('student'),
    DashboardController.getStudentDashboard
);

module.exports = router;