const env = require("../config/env");

function notFound(req, res) {
    res.status(404).json({ error: { code: "NOT_FOUND", message: "Endpoint not found." } });
}

function errorHandler(err, req, res, next) {
    if (res.headersSent) return next(err);

    // Do not expose SQL details or secrets to clients.
    const status = Number.isInteger(err.status) ? err.status : 500;
    if (status >= 500) console.error(err);

    res.status(status).json({
        error: {
            code: err.code || "INTERNAL_SERVER_ERROR",
            message: status >= 500 && env.NODE_ENV === "production"
                ? "An unexpected error occurred."
                : err.message || "An unexpected error occurred."
        }
    });
}

module.exports = { notFound, errorHandler };