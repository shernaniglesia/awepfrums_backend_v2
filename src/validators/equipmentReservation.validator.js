const { z } = require('zod');

const timeRegex = /^([01]\d|2[0-3]):([0-5]\d)(:[0-5]\d)?$/;

function toSeconds(timeStr) {
    const [h = 0, m = 0, s = 0] = String(timeStr).trim().split(':').map(Number);
    return h * 3600 + m * 60 + s;
}

const createEquipmentReservationSchema = z
    .object({
        equipment_id: z.coerce.number().int().positive('Equipment ID is required'),
        reservation_date: z
            .string()
            .regex(/^\d{4}-\d{2}-\d{2}$/, 'Reservation date must be YYYY-MM-DD'),
        start_time: z.string().regex(timeRegex, 'Start time must be HH:MM or HH:MM:SS'),
        end_time: z.string().regex(timeRegex, 'End time must be HH:MM or HH:MM:SS'),
        purpose: z
            .string()
            .trim()
            .min(2, 'Purpose must be at least 2 characters')
            .max(255, 'Purpose must not exceed 255 characters')
            .optional()
            .nullable(),
    })
    .refine((data) => toSeconds(data.end_time) > toSeconds(data.start_time), {
        message: 'End time must be later than start time',
        path: ['end_time'],
    });

const adminEquipmentStatusSchema = z.object({
    status: z.enum(['checked_out', 'returned'], {
        errorMap: () => ({ message: 'Admin can only mark status as checked_out or returned' }),
    }),
});

module.exports = {
    createEquipmentReservationSchema,
    adminEquipmentStatusSchema,
};