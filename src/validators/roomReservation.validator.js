const { z } = require('zod');

const timeRegex = /^([01]\d|2[0-3]):([0-5]\d)(:[0-5]\d)?$/;

const createRoomReservationSchema = z
    .object({
        semester_id: z.coerce.number().int().positive().optional(),
        room_id: z.coerce.number().int().positive('Room ID is required'),
        subject_id: z.coerce.number().int().positive('Subject ID is required'),
        section_id: z.coerce.number().int().positive('Year & Section ID is required'),
        reservation_date: z
            .string()
            .regex(/^\d{4}-\d{2}-\d{2}$/, 'Reservation date must be YYYY-MM-DD'),
        start_time: z.string().regex(timeRegex, 'Start time must be HH:MM or HH:MM:SS'),
        end_time: z.string().regex(timeRegex, 'End time must be HH:MM or HH:MM:SS'),
    })
    .refine((data) => data.end_time > data.start_time, {
        message: 'End time must be later than start time',
        path: ['end_time'],
    });

const reviewRoomReservationSchema = z.object({
    status: z.enum(['approved', 'rejected'], {
        errorMap: () => ({ message: 'Admin can only set status to approved or rejected' }),
    }),
});

module.exports = {
    createRoomReservationSchema,
    reviewRoomReservationSchema,
};