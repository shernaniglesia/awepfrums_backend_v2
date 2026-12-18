const { z } = require('zod');

const positiveId = z.coerce.number().int().positive('Must be a positive integer ID');

const createScheduleChangeRequestSchema = z
    .object({
        request_type: z.enum(['request', 'give', 'swap'], {
            errorMap: () => ({ message: 'request_type must be one of: request, give, swap' }),
        }),
        source_schedule_per_day_id: positiveId,
        target_schedule_per_day_id: positiveId.optional().nullable(),
        target_instructor_id: positiveId.optional().nullable(),
        target_subject_id: positiveId.optional().nullable(),
        target_section_id: positiveId.optional().nullable(),
    })
    .superRefine((data, ctx) => {
        if (data.request_type === 'request') {
            if (!data.target_subject_id) {
                ctx.addIssue({
                    code: z.ZodIssueCode.custom,
                    message: 'target_subject_id is required when requesting a schedule slot',
                    path: ['target_subject_id'],
                });
            }
            if (!data.target_section_id) {
                ctx.addIssue({
                    code: z.ZodIssueCode.custom,
                    message: 'target_section_id is required when requesting a schedule slot',
                    path: ['target_section_id'],
                });
            }
        }

        if (data.request_type === 'give') {
            if (!data.target_instructor_id) {
                ctx.addIssue({
                    code: z.ZodIssueCode.custom,
                    message: 'target_instructor_id is required when giving a schedule slot',
                    path: ['target_instructor_id'],
                });
            }
        }

        if (data.request_type === 'swap') {
            if (!data.target_schedule_per_day_id) {
                ctx.addIssue({
                    code: z.ZodIssueCode.custom,
                    message: 'target_schedule_per_day_id is required when swapping schedule slots',
                    path: ['target_schedule_per_day_id'],
                });
            }
        }
    });

const reviewScheduleChangeRequestSchema = z
    .object({
        status: z.enum(['approved', 'rejected'], {
            errorMap: () => ({ message: 'status must be either approved or rejected' }),
        }),
        target_subject_id: positiveId.optional().nullable(),
        target_section_id: positiveId.optional().nullable(),
    })
    .superRefine((data, ctx) => {
        if (data.status === 'approved') {
            if (data.target_subject_id && !data.target_section_id) {
                ctx.addIssue({
                    code: z.ZodIssueCode.custom,
                    message: 'target_section_id is required when target_subject_id is provided',
                    path: ['target_section_id'],
                });
            }
            if (data.target_section_id && !data.target_subject_id) {
                ctx.addIssue({
                    code: z.ZodIssueCode.custom,
                    message: 'target_subject_id is required when target_section_id is provided',
                    path: ['target_subject_id'],
                });
            }
        }
    });

module.exports = {
    createScheduleChangeRequestSchema,
    reviewScheduleChangeRequestSchema,
};