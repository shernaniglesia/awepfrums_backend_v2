const express = require('express');
const router = express.Router();
const ScheduleController = require('../controllers/schedule.controller');
const { authenticateToken, authorizeRoles } = require('../middleware/auth.middleware');
const { validate } = require('../middleware/validate.middleware');
const {
    createScheduleSchema,
    createSingleDateScheduleSchema,
    updateScheduleSchema,
    updateScheduleTimeSchema,
    deleteSchedulesQuerySchema,
} = require('../validators/schedule.validator');

// Read endpoints (authenticated users)
router.get('/allSchedules', authenticateToken, (req, res) =>
    ScheduleController.getAllSchedules(req, res)
);
router.get('/roomsched/:roomId', authenticateToken, (req, res) =>
    ScheduleController.getScheduleByRoom(req, res)
);
router.get('/:roomId/timetable', authenticateToken, (req, res) =>
    ScheduleController.getRoomTimetable(req, res)
);

// Write/mutation endpoints (admin only)
router.post(
    '/',
    authenticateToken,
    authorizeRoles('admin'),
    validate(createScheduleSchema),
    (req, res) => ScheduleController.createSchedule(req, res)
);
router.post(
    '/addSingleDateSchedule',
    authenticateToken,
    authorizeRoles('admin'),
    validate(createSingleDateScheduleSchema),
    (req, res) => ScheduleController.addSingleDateSchedule(req, res)
);
router.put(
    '/updateScheduleTime',
    authenticateToken,
    authorizeRoles('admin'),
    validate(updateScheduleTimeSchema),
    (req, res) => ScheduleController.updateScheduleTime(req, res)
);
router.put(
    '/:id',
    authenticateToken,
    authorizeRoles('admin'),
    validate(updateScheduleSchema),
    (req, res) => ScheduleController.updateSchedule(req, res)
);
router.delete(
    '/',
    authenticateToken,
    authorizeRoles('admin'),
    validate({ query: deleteSchedulesQuerySchema }),
    (req, res) => ScheduleController.deleteSchedules(req, res)
);
router.delete(
    '/:id/sched',
    authenticateToken,
    authorizeRoles('admin'),
    (req, res) => ScheduleController.deleteSpecificSched(req, res)
);

module.exports = router;