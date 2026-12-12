const jwt = require('jsonwebtoken');
const env = require('../config/env');
const pool = require('../config/database');

async function authenticateToken(req, res, next) {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (!token) {
        return res.status(401).json({ success: false, message: 'Access token missing or malformed.' });
    }

    try {
        const payload = jwt.verify(token, env.JWT_ACCESS_SECRET);
        req.user = payload; // { userId, email, activeRole, roles }
        next();
    } catch (error) {
        if (error.name === 'TokenExpiredError') {
            return res.status(401).json({ success: false, message: 'Access token expired.', code: 'TOKEN_EXPIRED' });
        }
        return res.status(403).json({ success: false, message: 'Invalid access token.' });
    }
}

function authorizeRoles(...allowedRoles) {
    return async (req, res, next) => {
        if (!req.user) {
            return res.status(401).json({ success: false, message: 'Unauthorized request.' });
        }

        const activeRole = req.user.activeRole;
        if (!activeRole || !allowedRoles.includes(activeRole)) {
            return res.status(403).json({
                success: false,
                message: `Access denied. Required role(s): ${allowedRoles.join(', ')}. Active role is '${activeRole}'.`,
            });
        }

        // Verify current status in database
        const [rows] = await pool.query('SELECT status FROM users WHERE id = ?', [req.user.userId]);
        if (rows.length === 0 || rows[0].status !== 'active') {
            return res.status(403).json({ success: false, message: 'User account is restricted, archived, or inactive.' });
        }

        next();
    };
}

module.exports = { authenticateToken, authorizeRoles };