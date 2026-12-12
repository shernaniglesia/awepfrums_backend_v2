const { z } = require('zod');

const createEquipmentSchema = z.object({
    name: z
        .string()
        .trim()
        .min(1, 'Equipment name is required')
        .max(100, 'Equipment name must not exceed 100 characters'),
    category: z
        .string()
        .trim()
        .min(1, 'Category is required')
        .max(100, 'Category must not exceed 100 characters'),
    description: z
        .string()
        .trim()
        .max(500, 'Description must not exceed 500 characters')
        .optional()
        .nullable(),
    status: z
        .enum(['available', 'in_use', 'maintenance', 'unavailable'])
        .optional()
        .default('available'),
});

const updateEquipmentSchema = z
    .object({
        name: z
            .string()
            .trim()
            .min(1, 'Equipment name cannot be empty')
            .max(100, 'Equipment name must not exceed 100 characters')
            .optional(),
        category: z
            .string()
            .trim()
            .min(1, 'Category cannot be empty')
            .max(100, 'Category must not exceed 100 characters')
            .optional(),
        description: z
            .string()
            .trim()
            .max(500, 'Description must not exceed 500 characters')
            .optional()
            .nullable(),
        status: z
            .enum(['available', 'in_use', 'maintenance', 'unavailable'])
            .optional(),
        is_archived: z.boolean().optional(),
    })
    .refine((data) => Object.keys(data).length > 0, {
        message: 'At least one field must be provided for update',
    });

module.exports = {
    createEquipmentSchema,
    updateEquipmentSchema,
};