const { z } = require('zod');
const cbsuaEmailSchema = z.string().email().refine((val) => val.toLowerCase().endsWith('@cbsua.edu.ph'), {
    message: 'Email must end with @cbsua.edu.ph',
});

const createUserSchema = z.object({
    first_name: z.string().min(1).max(100),
    last_name: z.string().min(1).max(100),
    email: cbsuaEmailSchema,
    password: z.string().min(8),
    roles: z.array(z.enum(['admin', 'instructor', 'student'])).min(1, 'At least one role is required'),
});

const updateUserSchema = z.object({
    first_name: z.string().min(1).max(100).optional(),
    last_name: z.string().min(1).max(100).optional(),
    email: cbsuaEmailSchema.optional(),
    status: z.enum(['pending', 'active', 'restricted', 'archived']).optional(),
    roles: z.array(z.enum(['admin', 'instructor', 'student'])).optional(),
});

module.exports = { createUserSchema, updateUserSchema };