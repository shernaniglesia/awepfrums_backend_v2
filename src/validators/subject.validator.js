const { z } = require('zod');

const createSubjectSchema = z.object({
    subject_code: z
        .string()
        .trim()
        .min(1, 'Subject code is required')
        .max(30, 'Subject code must not exceed 30 characters'),
    subject_description: z
        .string()
        .trim()
        .min(1, 'Subject description is required')
        .max(255, 'Subject description must not exceed 255 characters'),
});

const updateSubjectSchema = z
    .object({
        subject_code: z
            .string()
            .trim()
            .min(1, 'Subject code cannot be empty')
            .max(30, 'Subject code must not exceed 30 characters')
            .optional(),
        subject_description: z
            .string()
            .trim()
            .min(1, 'Subject description cannot be empty')
            .max(255, 'Subject description must not exceed 255 characters')
            .optional(),
        is_archived: z.boolean().optional(),
    })
    .refine((data) => Object.keys(data).length > 0, {
        message: 'At least one field must be provided for update',
    });

module.exports = {
    createSubjectSchema,
    updateSubjectSchema,
};