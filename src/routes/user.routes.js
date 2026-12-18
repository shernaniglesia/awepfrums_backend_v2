const { Router } = require('express');
const UserController = require('../controllers/user.controller');
const { authenticateToken, authorizeRoles } = require('../middleware/auth.middleware');
const {
    createUserSchema,
    updateUserSchema
} = require('../validators/user.validator');
const { validate } = require('../middleware/validate.middleware');
const router = Router();

router.get('/', authenticateToken, UserController.getUsers);
router.post('/', validate(createUserSchema), authenticateToken, authorizeRoles('admin'), UserController.createUser);
router.put('/:id', validate(updateUserSchema), authenticateToken, authorizeRoles('admin'), UserController.updateUser);

module.exports = router;