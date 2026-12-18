const express = require('express');
const router = express.Router();
const ScheduleChangeRequestController = require('../controllers/scheduleChangeRequest.controller');
const { authenticateToken, authorizeRoles } = require('../middleware/auth.middleware');
const { validate } = require('../middleware/validate.middleware');
const {
    createScheduleChangeRequestSchema,
    reviewScheduleChangeRequestSchema,
} = require('../validators/scheduleChangeRequest.validator');

router.get(
    '/my',
    authenticateToken,
    authorizeRoles('instructor'),
    (req, res) => ScheduleChangeRequestController.getMyRequests(req, res)
);

router.post(
    '/',
    authenticateToken,
    authorizeRoles('instructor'),
    validate(createScheduleChangeRequestSchema),
    (req, res) => ScheduleChangeRequestController.createRequest(req, res)
);

router.patch(
    '/:id/review',
    authenticateToken,
    authorizeRoles('instructor', 'admin'),
    validate(reviewScheduleChangeRequestSchema),
    (req, res) => ScheduleChangeRequestController.reviewRequest(req, res)
);

router.patch(
    '/:id/cancel',
    authenticateToken,
    authorizeRoles('instructor'),
    (req, res) => ScheduleChangeRequestController.cancelRequest(req, res)
);

module.exports = router;