const express = require('express');
const router = express.Router();
const RoomReservationController = require('../controllers/roomReservation.controller');
const { authenticateToken, authorizeRoles } = require('../middleware/auth.middleware');
const { validate } = require('../middleware/validate.middleware');
const {
    createRoomReservationSchema,
    reviewRoomReservationSchema,
} = require('../validators/roomReservation.validator');

// Admin: view all reservations
router.get(
    '/',
    authenticateToken,
    authorizeRoles('admin'),
    RoomReservationController.getReservations
);

// Instructor: view own reservations
router.get(
    '/my',
    authenticateToken,
    authorizeRoles('instructor'),
    RoomReservationController.getMyReservations
);

// Instructor ONLY: create a room reservation (admin cannot create)
router.post(
    '/',
    authenticateToken,
    authorizeRoles('instructor'),
    validate(createRoomReservationSchema),
    RoomReservationController.createReservation
);

// Admin ONLY: approve or reject a room reservation
router.patch(
    '/:id/status',
    authenticateToken,
    authorizeRoles('admin'),
    validate(reviewRoomReservationSchema),
    RoomReservationController.reviewReservation
);

// Instructor ONLY: cancel own room reservation
router.patch(
    '/:id/cancel',
    authenticateToken,
    authorizeRoles('instructor'),
    RoomReservationController.cancelReservation
);

module.exports = router;