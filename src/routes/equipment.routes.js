const { Router } = require('express');
const EquipmentController = require('../controllers/equipment.controller');
const { authenticateToken, authorizeRoles } = require('../middleware/auth.middleware');
const { createEquipmentSchema, updateEquipmentSchema } = require('../validators/equipment.validator');
const { validate } = require('../middleware/validate.middleware');
const router = Router();

router.get('/', authenticateToken, EquipmentController.getEquipment);
router.post(
    '/',
    authenticateToken,
    authorizeRoles('admin'),
    validate(createEquipmentSchema),
    EquipmentController.createEquipment
);
router.put(
    '/:id',
    authenticateToken,
    authorizeRoles('admin'),
    validate(updateEquipmentSchema),
    EquipmentController.updateEquipment
);

module.exports = router;