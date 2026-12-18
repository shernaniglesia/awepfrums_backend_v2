const express = require('express');
const router = express.Router();
const EquipmentReservationController = require('../controllers/equipmentReservation.controller');
const { authenticateToken, authorizeRoles } = require('../middleware/auth.middleware');
const { validate } = require('../middleware/validate.middleware');
const {
    createEquipmentReservationSchema,
    adminEquipmentStatusSchema,
} = require('../validators/equipmentReservation.validator');

// Admin: view all equipment reservations
router.get(
    '/',
    authenticateToken,
    authorizeRoles('admin'),
    EquipmentReservationController.getReservations
);

// Instructor & Student: view own equipment reservations
router.get(
    '/my',
    authenticateToken,
    authorizeRoles('instructor', 'student'),
    EquipmentReservationController.getMyReservations
);

// Instructor & Student: reserve equipment
router.post(
    '/',
    authenticateToken,
    authorizeRoles('instructor', 'student'),
    validate(createEquipmentReservationSchema),
    EquipmentReservationController.createReservation
);

// Instructor & Student: cancel own equipment reservation
router.patch(
    '/:id/cancel',
    authenticateToken,
    authorizeRoles('instructor', 'student'),
    EquipmentReservationController.cancelReservation
);

// Admin only: mark reservation as checked_out or returned
router.patch(
    '/:id/status',
    authenticateToken,
    authorizeRoles('admin'),
    validate(adminEquipmentStatusSchema),
    EquipmentReservationController.updateStatusByAdmin
);

module.exports = router;