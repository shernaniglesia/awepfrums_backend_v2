const pool = require('../config/database');

class ActivityLogService {
    async getLogs(filters = {}) {
        let {
            page = 1,
            limit = 20,
            search = '',
            role_used = '',
            module = '',
            startDate = '',
            endDate = '',
        } = filters;

        page = Math.max(1, parseInt(page, 10) || 1);
        limit = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
        const offset = (page - 1) * limit;

        let baseSql = `
      FROM activity_logs al
      LEFT JOIN users u ON al.user_id = u.id
      WHERE 1=1
    `;
        const params = [];

        if (search && String(search).trim()) {
            const q = `%${String(search).trim()}%`;
            baseSql += `
        AND (
          al.action LIKE ?
          OR al.module LIKE ?
          OR al.details LIKE ?
          OR al.ip_address LIKE ?
          OR u.email LIKE ?
          OR CONCAT(COALESCE(u.first_name, ''), ' ', COALESCE(u.last_name, '')) LIKE ?
        )
      `;
            params.push(q, q, q, q, q, q);
        }

        if (role_used && String(role_used).trim()) {
            baseSql += ` AND al.role_used = ?`;
            params.push(String(role_used).trim());
        }

        if (module && String(module).trim()) {
            baseSql += ` AND al.module = ?`;
            params.push(String(module).trim());
        }

        if (startDate && String(startDate).trim()) {
            baseSql += ` AND al.created_at >= ?`;
            params.push(`${String(startDate).trim()} 00:00:00`);
        }

        if (endDate && String(endDate).trim()) {
            baseSql += ` AND al.created_at <= ?`;
            params.push(`${String(endDate).trim()} 23:59:59`);
        }

        const [[countRow]] = await pool.query(
            `SELECT COUNT(*) AS total ${baseSql}`,
            params
        );
        const total = countRow ? Number(countRow.total) : 0;

        const [rows] = await pool.query(
            `SELECT
        al.id,
        al.user_id,
        al.role_used,
        al.action,
        al.module,
        al.target_id,
        al.details,
        al.ip_address,
        al.created_at,
        u.first_name,
        u.last_name,
        u.email
       ${baseSql}
       ORDER BY al.created_at DESC, al.id DESC
       LIMIT ? OFFSET ?`,
            [...params, limit, offset]
        );

        const [moduleRows] = await pool.query(
            `SELECT DISTINCT module FROM activity_logs WHERE module IS NOT NULL AND module != '' ORDER BY module ASC`
        );

        const logs = rows.map((row) => {
            let parsedDetails = row.details;
            if (typeof row.details === 'string' && row.details.trim()) {
                try {
                    parsedDetails = JSON.parse(row.details);
                } catch (_) {
                    parsedDetails = row.details;
                }
            }
            return {
                ...row,
                actor_name:
                    row.first_name || row.last_name
                        ? `${row.first_name || ''} ${row.last_name || ''}`.trim()
                        : null,
                parsed_details: parsedDetails,
            };
        });

        return {
            data: logs,
            total,
            page,
            limit,
            modules: moduleRows.map((m) => m.module),
        };
    }

    async getMyLogs(userId, filters = {}) {
        const numericUserId = Number(userId);
        if (!Number.isInteger(numericUserId) || numericUserId <= 0) {
            throw new Error('Invalid user ID.');
        }

        let {
            page = 1,
            limit = 10,
            search = '',
            action = '',
            module = '',
            startDate = '',
            endDate = '',
        } = filters;

        page = Math.max(1, parseInt(page, 10) || 1);
        limit = Math.min(100, Math.max(1, parseInt(limit, 10) || 10));
        const offset = (page - 1) * limit;

        let baseSql = `
      FROM activity_logs al
      LEFT JOIN users u ON al.user_id = u.id
      WHERE al.user_id = ?
    `;
        const params = [numericUserId];

        if (search && String(search).trim()) {
            const q = `%${String(search).trim()}%`;
            baseSql += `
        AND (
          al.action LIKE ?
          OR al.module LIKE ?
          OR al.details LIKE ?
          OR al.ip_address LIKE ?
        )
      `;
            params.push(q, q, q, q);
        }

        if (action && String(action).trim()) {
            baseSql += ` AND UPPER(al.action) = UPPER(?)`;
            params.push(String(action).trim());
        }

        if (module && String(module).trim()) {
            baseSql += ` AND al.module = ?`;
            params.push(String(module).trim());
        }

        if (startDate && String(startDate).trim()) {
            baseSql += ` AND al.created_at >= ?`;
            params.push(`${String(startDate).trim()} 00:00:00`);
        }

        if (endDate && String(endDate).trim()) {
            baseSql += ` AND al.created_at <= ?`;
            params.push(`${String(endDate).trim()} 23:59:59`);
        }

        const [[countRow]] = await pool.query(
            `SELECT COUNT(*) AS total ${baseSql}`,
            params
        );
        const total = countRow ? Number(countRow.total) : 0;

        const [rows] = await pool.query(
            `SELECT
        al.id,
        al.user_id,
        al.role_used,
        al.action,
        al.module,
        al.target_id,
        al.details,
        al.ip_address,
        al.created_at,
        u.first_name,
        u.last_name,
        u.email
       ${baseSql}
       ORDER BY al.created_at DESC, al.id DESC
       LIMIT ? OFFSET ?`,
            [...params, limit, offset]
        );

        const logs = rows.map((row) => {
            let parsedDetails = row.details;
            if (typeof row.details === 'string' && row.details.trim()) {
                try {
                    parsedDetails = JSON.parse(row.details);
                } catch (_) {
                    parsedDetails = row.details;
                }
            }
            return {
                ...row,
                actor_name:
                    row.first_name || row.last_name
                        ? `${row.first_name || ''} ${row.last_name || ''}`.trim()
                        : null,
                parsed_details: parsedDetails,
            };
        });

        return {
            data: logs,
            total,
            page,
            limit,
        };
    }
}

module.exports = new ActivityLogService();