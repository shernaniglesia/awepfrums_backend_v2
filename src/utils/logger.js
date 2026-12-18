const pool = require('../config/database');

function normalizeIp(ip) {
    if (!ip) return null;
    if (Array.isArray(ip)) ip = ip[0];
    return String(ip).replace(/^::ffff:/, '').slice(0, 45);
}

/**
 * Records an audit/activity entry into `activity_logs`.
 * Can run inside an active MySQL transaction (`executor` = `conn`) or standalone (`pool`).
 *
 * @param {object|null} executor - MySQL connection/pool, or null to default to `pool`
 * @param {number|null} userId - Acting user's ID (null for unauthenticated/system events)
 * @param {'admin'|'instructor'|'student'|'system'} [roleUsed='system']
 * @param {string} action - e.g. 'CREATE_SEMESTER', 'LOGIN_SUCCESS'
 * @param {string} module - e.g. 'semesters', 'auth', 'rooms'
 * @param {number|null} [targetId=null] - Affected record ID
 * @param {object|string|null} [details=null] - JSON-serializable metadata or string
 * @param {string|null} [ipAddress=null] - Client IP from req.ip / req.headers
 */
async function logActivity(
    executor,
    userId = null,
    roleUsed = 'system',
    action,
    module,
    targetId = null,
    details = null,
    ipAddress = null
) {
    const db = executor && typeof executor.query === 'function' ? executor : pool;

    const validRoles = ['admin', 'instructor', 'student', 'system'];
    const safeRole = validRoles.includes(roleUsed) ? roleUsed : 'system';
    const safeUserId = userId !== undefined && userId !== null ? Number(userId) : null;
    const safeTargetId =
        targetId !== undefined && targetId !== null && !Number.isNaN(Number(targetId))
            ? Number(targetId)
            : null;

    let serializedDetails = null;
    if (details !== undefined && details !== null) {
        serializedDetails =
            typeof details === 'string' ? details : JSON.stringify(details);
    }

    const cleanIp = normalizeIp(ipAddress);

    try {
        await db.query(
            `INSERT INTO activity_logs
        (user_id, role_used, action, module, target_id, details, ip_address)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [
                Number.isNaN(safeUserId) ? null : safeUserId,
                safeRole,
                String(action).slice(0, 100),
                String(module).slice(0, 50),
                safeTargetId,
                serializedDetails,
                cleanIp,
            ]
        );
    } catch (err) {
        // Do not break primary business operations if audit logging fails
        console.error('[ActivityLogger] Failed to write activity log:', err.message);
    }
}

module.exports = {
    logActivity,
    normalizeIp,
};