const { z } = require('zod');

const baseSemesterSchema = z.object({
  semester_name: z
    .string()
    .trim()
    .min(1, 'Semester name is required')
    .max(100, 'Semester name must not exceed 100 characters'),
  school_year: z
    .string()
    .trim()
    .min(1, 'School year is required')
    .max(20, 'School year must not exceed 20 characters'),
  start_date: z
    .string()
    .refine((val) => !isNaN(Date.parse(val)), { message: 'Invalid start date' }),
  end_date: z
    .string()
    .refine((val) => !isNaN(Date.parse(val)), { message: 'Invalid end date' }),
  is_active: z.boolean().optional().default(false),
});

const createSemesterSchema = baseSemesterSchema.refine(
  (data) => new Date(data.end_date) >= new Date(data.start_date),
  {
    message: 'End date must be on or after the start date',
    path: ['end_date'],
  }
);

const updateSemesterSchema = baseSemesterSchema
  .extend({
    is_archived: z.boolean().optional(),
  })
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  })
  .refine(
    (data) => {
      if (data.start_date && data.end_date) {
        return new Date(data.end_date) >= new Date(data.start_date);
      }
      return true;
    },
    {
      message: 'End date must be on or after the start date',
      path: ['end_date'],
    }
  );

module.exports = {
  createSemesterSchema,
  updateSemesterSchema,
};