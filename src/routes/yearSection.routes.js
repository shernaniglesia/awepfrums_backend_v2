const express = require('express');
const router = express.Router();
const YearSectionController = require('../controllers/yearSection.controller');
const { authenticateToken, authorizeRoles } = require('../middleware/auth.middleware');
const {
    createYearSectionSchema,
    updateYearSectionSchema,
} = require('../validators/yearSection.validator');
const { validate } = require('../middleware/validate.middleware');

router.get('/', authenticateToken, YearSectionController.getYearSections);
router.post(
    '/',
    authenticateToken,
    authorizeRoles('admin'),
    validate(createYearSectionSchema),
    YearSectionController.createYearSection
);
router.put(
    '/:id',
    authenticateToken,
    authorizeRoles('admin'),
    validate(updateYearSectionSchema),
    YearSectionController.updateYearSection
);

module.exports = router;