const { z } = require('zod');

const createYearSectionSchema = z.object({
    section_name: z
        .string()
        .trim()
        .min(1, 'Year & section name is required')
        .max(100, 'Year & section name must not exceed 100 characters'),
});

const updateYearSectionSchema = z
    .object({
        section_name: z
            .string()
            .trim()
            .min(1, 'Year & section name cannot be empty')
            .max(100, 'Year & section name must not exceed 100 characters')
            .optional(),
        is_archived: z.boolean().optional(),
    })
    .refine((data) => Object.keys(data).length > 0, {
        message: 'At least one field must be provided for update',
    });

module.exports = {
    createYearSectionSchema,
    updateYearSectionSchema,
};