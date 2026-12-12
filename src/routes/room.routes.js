const { Router } = require('express');
const RoomController = require('../controllers/room.controller');
const { authenticateToken, authorizeRoles } = require('../middleware/auth.middleware');
const { validate } = require('../middleware/validate.middleware');
const router = Router();

router.get('/', authenticateToken, RoomController.getRooms);
router.post('/', authenticateToken, authorizeRoles('admin'), RoomController.createRoom);
router.put('/:id', authenticateToken, authorizeRoles('admin'), RoomController.updateRoom);

module.exports = router;