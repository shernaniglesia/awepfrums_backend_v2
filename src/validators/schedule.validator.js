const { z } = require('zod');

const timeRegex = /^([01]\d|2[0-3]):([0-5]\d)(:[0-5]\d)?$/;
const dateRegex = /^\d{4}-\d{2}-\d{2}$/;

const dayInputSchema = z.union([
    z.enum([
        'Monday',
        'Tuesday',
        'Wednesday',
        'Thursday',
        'Friday',
        'Saturday',
        'Sunday',
        'Mon',
        'Tue',
        'Wed',
        'Thu',
        'Fri',
        'Sat',
        'Sun',
    ]),
    z.coerce.number().int().min(0).max(6),
]);

const createScheduleSchema = z
    .object({
        semester_id: z.coerce.number().int().positive('Semester ID is required'),
        room_id: z.coerce.number().int().positive('Room ID is required'),
        instructor_id: z.coerce.number().int().positive('Instructor ID is required'),
        subject_id: z.coerce.number().int().positive('Subject ID is required'),
        section_id: z.coerce.number().int().positive('Section ID is required'),
        start_time: z.string().regex(timeRegex, 'Start time must be HH:MM or HH:MM:SS'),
        end_time: z.string().regex(timeRegex, 'End time must be HH:MM or HH:MM:SS'),
        delivery_mode: z.enum(['synchronous', 'asynchronous']).optional().default('synchronous'),
        days: z.array(dayInputSchema).min(1, 'At least one day of the week is required'),
    })
    .refine((data) => data.end_time > data.start_time, {
        message: 'End time must be later than start time',
        path: ['end_time'],
    });

const createSingleDateScheduleSchema = z
    .object({
        semester_id: z.coerce.number().int().positive('Semester ID is required'),
        room_id: z.coerce.number().int().positive('Room ID is required'),
        instructor_id: z.coerce.number().int().positive('Instructor ID is required'),
        subject_id: z.coerce.number().int().positive('Subject ID is required'),
        section_id: z.coerce.number().int().positive('Section ID is required'),
        date: z.string().regex(dateRegex, 'Date must be YYYY-MM-DD'),
        start_time: z.string().regex(timeRegex, 'Start time must be HH:MM or HH:MM:SS'),
        end_time: z.string().regex(timeRegex, 'End time must be HH:MM or HH:MM:SS'),
        delivery_mode: z.enum(['synchronous', 'asynchronous']).optional().default('synchronous'),
    })
    .refine((data) => data.end_time > data.start_time, {
        message: 'End time must be later than start time',
        path: ['end_time'],
    });

const updateScheduleSchema = z
    .object({
        semester_id: z.coerce.number().int().positive().optional(),
        room_id: z.coerce.number().int().positive().optional(),
        instructor_id: z.coerce.number().int().positive().optional(),
        subject_id: z.coerce.number().int().positive().optional(),
        section_id: z.coerce.number().int().positive().optional(),
        start_time: z.string().regex(timeRegex).optional(),
        end_time: z.string().regex(timeRegex).optional(),
        delivery_mode: z.enum(['synchronous', 'asynchronous']).optional(),
        days: z.array(dayInputSchema).min(1).optional(),
    })
    .refine((data) => Object.keys(data).length > 0, {
        message: 'At least one field must be provided for update',
    })
    .refine(
        (data) => {
            if (data.start_time && data.end_time) {
                return data.end_time > data.start_time;
            }
            return true;
        },
        {
            message: 'End time must be later than start time',
            path: ['end_time'],
        }
    );

const updateScheduleTimeSchema = z
    .object({
        schedule_id: z.coerce.number().int().positive().optional(),
        occurrence_id: z.coerce.number().int().positive().optional(),
        oid: z.coerce.number().int().positive().optional(),
        date: z.string().regex(dateRegex, 'Date must be YYYY-MM-DD'),
        start_time: z.string().regex(timeRegex, 'Start time must be HH:MM or HH:MM:SS'),
        end_time: z.string().regex(timeRegex, 'End time must be HH:MM or HH:MM:SS'),
        room_id: z.coerce.number().int().positive('Room ID is required'),
        delivery_mode: z.enum(['synchronous', 'asynchronous']).optional(),
    })
    .refine((data) => Boolean(data.occurrence_id || data.oid), {
        message: 'Occurrence ID (occurrence_id or oid) is required',
        path: ['occurrence_id'],
    })
    .refine((data) => data.end_time > data.start_time, {
        message: 'End time must be later than start time',
        path: ['end_time'],
    });

const deleteSchedulesQuerySchema = z.object({
    ids: z
        .string()
        .trim()
        .min(1, 'Schedule IDs query parameter is required')
        .refine(
            (val) =>
                val
                    .split(',')
                    .map((s) => Number(s.trim()))
                    .every((n) => Number.isInteger(n) && n > 0),
            { message: 'ids must be a comma-separated list of positive integers' }
        ),
});

module.exports = {
    createScheduleSchema,
    createSingleDateScheduleSchema,
    updateScheduleSchema,
    updateScheduleTimeSchema,
    deleteSchedulesQuerySchema,
};