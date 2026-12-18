const { Router } = require('express');
const SubjectController = require('../controllers/subject.controller');
const { authenticateToken, authorizeRoles } = require('../middleware/auth.middleware');
const { createSubjectSchema, updateSubjectSchema } = require('../validators/subject.validator');
const { validate } = require('../middleware/validate.middleware');
const router = Router();

router.get('/', authenticateToken, SubjectController.getSubjects);
router.post(
    '/',
    authenticateToken,
    authorizeRoles('admin'),
    validate(createSubjectSchema),
    SubjectController.createSubject
);
router.put(
    '/:id',
    authenticateToken,
    authorizeRoles('admin'),
    validate(updateSubjectSchema),
    SubjectController.updateSubject
);

module.exports = router;