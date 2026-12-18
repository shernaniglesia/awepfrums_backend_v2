const { z } = require('zod');

const cbsuaEmailSchema = z
    .string()
    .email('Invalid email format')
    .refine((val) => val.toLowerCase().endsWith('@cbsua.edu.ph'), {
        message: 'Email must be an official CBSUA account ending in @cbsua.edu.ph',
    });

const signupSchema = z.object({
    first_name: z.string().min(1, 'First name is required').max(100),
    last_name: z.string().min(1, 'Last name is required').max(100),
    email: cbsuaEmailSchema,
    password: z.string().min(8, 'Password must be at least 8 characters long'),
});

const loginSchema = z.object({
    email: cbsuaEmailSchema,
    password: z.string().min(1, 'Password is required'),
});

const verifyOtpSchema = z.object({
    email: cbsuaEmailSchema,
    code: z.string().length(6, 'OTP code must be exactly 6 digits'),
    purpose: z.enum(['login_2fa', 'email_verification', 'password_reset']),
});

const resendOtpSchema = z.object({
    email: cbsuaEmailSchema,
    purpose: z.enum(['login_2fa', 'email_verification', 'password_reset']),
});

const refreshTokenSchema = z.object({
    refresh_token: z.string().min(1, 'Refresh token is required'),
});

const selectRoleSchema = z.object({
    selection_token: z.string().min(1, 'Selection token is required'),
    role: z.enum(['admin', 'instructor', 'student']),
});

const forgotPasswordSchema = z.object({
    email: cbsuaEmailSchema,
});

const resetPasswordSchema = z.object({
    email: cbsuaEmailSchema,
    code: z.string().length(6, 'OTP code must be exactly 6 digits'),
    new_password: z.string().min(8, 'New password must be at least 8 characters long'),
});

const changePasswordSchema = z.object({
    currentPassword: z.string().min(1, 'Current password is required'),
    newPassword: z
        .string()
        .min(8, 'Password must be at least 8 characters')
        .regex(/[A-Z]/, 'Password must contain an uppercase letter')
        .regex(/[a-z]/, 'Password must contain a lowercase letter')
        .regex(/[0-9]/, 'Password must contain a number')
        .regex(/[@$!%*?&]/, 'Password must contain a special character (@$!%*?&)'),
    confirmPassword: z.string().min(1, 'Please confirm your new password'),
})
    .refine((data) => data.newPassword === data.confirmPassword, {
        message: 'New password and confirmation do not match',
        path: ['confirmPassword'],
    });

const updateProfileSchema = z.object({
    first_name: z
        .string()
        .trim()
        .min(2, 'First name must be at least 2 characters')
        .max(100, 'First name must not exceed 100 characters'),
    last_name: z
        .string()
        .trim()
        .min(2, 'Last name must be at least 2 characters')
        .max(100, 'Last name must not exceed 100 characters'),
});

module.exports = {
    signupSchema,
    loginSchema,
    verifyOtpSchema,
    resendOtpSchema,
    refreshTokenSchema,
    selectRoleSchema,
    forgotPasswordSchema,
    resetPasswordSchema,
    changePasswordSchema,
    updateProfileSchema
};