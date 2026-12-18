const { Router } = require('express');
const AuthController = require('../controllers/auth.controller');
const { authenticateToken } = require('../middleware/auth.middleware');
const {
    signupSchema,
    loginSchema,
    verifyOtpSchema,
    resendOtpSchema,
    refreshTokenSchema,
    selectRoleSchema,
    forgotPasswordSchema,
    resetPasswordSchema,
    changePasswordSchema,
    updateProfileSchema,
} = require('../validators/auth.validator');

const { validate } = require('../middleware/validate.middleware');

const router = Router();

router.post('/signup', validate(signupSchema), AuthController.signup);
router.post('/verify-otp', validate(verifyOtpSchema), AuthController.verifyOtp);
router.post('/resend-otp', validate(resendOtpSchema), AuthController.resendOtp);
router.post('/login', validate(loginSchema), AuthController.login);
router.post('/select-role', validate(selectRoleSchema), AuthController.selectRole);
router.post('/refresh-token', validate(refreshTokenSchema), AuthController.refreshToken);
router.post('/forgot-password', validate(forgotPasswordSchema), AuthController.forgotPassword);
router.post('/reset-password', validate(resetPasswordSchema), AuthController.resetPassword);
router.post('/logout', authenticateToken, validate(refreshTokenSchema), AuthController.logout);
router.patch('/change-password', authenticateToken, validate(changePasswordSchema), AuthController.changePassword);
router.get('/me', authenticateToken, AuthController.getProfile);
router.patch('/me', authenticateToken, validate(updateProfileSchema), AuthController.updateProfile);

module.exports = router;