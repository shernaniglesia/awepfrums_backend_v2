const { Router } = require('express');
const SemesterController = require('../controllers/semester.controller');
const { authenticateToken, authorizeRoles } = require('../middleware/auth.middleware');
const { createSemesterSchema, updateSemesterSchema } = require('../validators/semester.validator');
const { validate } = require('../middleware/validate.middleware');
const router = Router();

router.get('/', authenticateToken, SemesterController.getSemesters);
router.post('/', authenticateToken, authorizeRoles('admin'), validate(createSemesterSchema), SemesterController.createSemester);
router.put('/:id', authenticateToken, authorizeRoles('admin'), validate(updateSemesterSchema), SemesterController.updateSemester);
router.get('/active', authenticateToken, SemesterController.getActiveSemester);

module.exports = router;