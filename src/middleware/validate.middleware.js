const { ZodError } = require('zod');

/**
 * Express middleware factory for Zod validation.
 * Accepts either:
 *   - A single Zod schema (validates `req.body` and assigns parsed data back to `req.body`)
 *   - Or an object `{ body, query, params }` containing Zod schemas for each request part
 *
 * @param {import('zod').ZodTypeAny | { body?: import('zod').ZodTypeAny, query?: import('zod').ZodTypeAny, params?: import('zod').ZodTypeAny }} schemaOrTargets
 */
function validate(schemaOrTargets) {
    return (req, res, next) => {
        try {
            const isTargetMap =
                schemaOrTargets &&
                typeof schemaOrTargets === 'object' &&
                typeof schemaOrTargets.parse !== 'function' &&
                (schemaOrTargets.body || schemaOrTargets.query || schemaOrTargets.params);

            if (isTargetMap) {
                if (schemaOrTargets.params) {
                    req.params = schemaOrTargets.params.parse(req.params);
                }
                if (schemaOrTargets.query) {
                    req.query = schemaOrTargets.query.parse(req.query);
                }
                if (schemaOrTargets.body) {
                    req.body = schemaOrTargets.body.parse(req.body);
                }
            } else {
                req.body = schemaOrTargets.parse(req.body);
            }

            return next();
        } catch (err) {
            if (err instanceof ZodError) {
                const errors = err.issues.map((issue) => ({
                    field: issue.path.length > 0 ? issue.path.join('.') : 'body',
                    message: issue.message,
                }));

                return res.status(400).json({
                    success: false,
                    message: errors[0]?.message || 'Validation failed.',
                    errors,
                });
            }

            return next(err);
        }
    };
}

module.exports = {
    validate,
};