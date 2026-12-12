// const bcrypt = require('bcryptjs');
// const jwt = require('jsonwebtoken');
// const crypto = require('crypto');
// const pool = require('../config/database');
// const env = require('../config/env');
// const { sendOtpEmail } = require('../utils/email');

// async function logActivity(conn, userId, roleUsed, action, moduleName, targetId, details, ip) {
//     await conn.query(
//         `INSERT INTO activity_logs (user_id, role_used, action, module, target_id, details, ip_address)
//      VALUES (?, ?, ?, ?, ?, ?, ?)`,
//         [userId || null, roleUsed, action, moduleName, targetId || null, details ? JSON.stringify(details) : null, ip || null]
//     );
// }

// class AuthService {
//     async signup(data, ip) {
//         const conn = await pool.getConnection();
//         try {
//             await conn.beginTransaction();

//             const [existing] = await conn.query('SELECT id FROM users WHERE email = ?', [data.email]);
//             if (existing.length > 0) {
//                 throw new Error('Email is already registered.');
//             }

//             const passwordHash = await bcrypt.hash(data.password, 12);
//             const [userRes] = await conn.query(
//                 `INSERT INTO users (first_name, last_name, email, password_hash, status)
//          VALUES (?, ?, ?, ?, 'pending')`,
//                 [data.first_name, data.last_name, data.email, passwordHash]
//             );
//             const userId = userRes.insertId;

//             const [studentRole] = await conn.query("SELECT id FROM roles WHERE name = 'student'");
//             await conn.query('INSERT INTO user_roles (user_id, role_id) VALUES (?, ?)', [userId, studentRole[0].id]);

//             const rawOtp = Math.floor(100000 + Math.random() * 900000).toString();
//             const otpHash = await bcrypt.hash(rawOtp, 10);
//             const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

//             await conn.query(
//                 `INSERT INTO otp_codes (user_id, code_hash, purpose, expires_at) VALUES (?, ?, 'email_verification', ?)`,
//                 [userId, otpHash, expiresAt]
//             );

//             await sendOtpEmail(data.email, rawOtp, 'email_verification');
//             await logActivity(conn, userId, 'student', 'SIGNUP_SUCCESS', 'auth', userId, { email: data.email }, ip);

//             await conn.commit();
//             return { message: 'Signup successful. Please verify your email with the OTP sent to your CBSUA inbox.' };
//         } catch (error) {
//             await conn.rollback();
//             throw error;
//         } finally {
//             conn.release();
//         }
//     }

//     async verifyOtp(email, code, purpose, ip) {
//         const conn = await pool.getConnection();
//         try {
//             await conn.beginTransaction();

//             const [userRows] = await conn.query('SELECT id FROM users WHERE email = ?', [email]);
//             if (userRows.length === 0) throw new Error('User not found.');
//             const userId = userRows[0].id;

//             const [otpRows] = await conn.query(
//                 `SELECT * FROM otp_codes WHERE user_id = ? AND purpose = ? AND used = FALSE AND expires_at > NOW() ORDER BY created_at DESC LIMIT 1`,
//                 [userId, purpose]
//             );

//             if (otpRows.length === 0) throw new Error('Invalid or expired OTP code.');
//             const otpRecord = otpRows[0];

//             const isValid = await bcrypt.compare(code, otpRecord.code_hash);
//             if (!isValid) throw new Error('Invalid OTP code.');

//             await conn.query('UPDATE otp_codes SET used = TRUE WHERE id = ?', [otpRecord.id]);

//             if (purpose === 'email_verification') {
//                 await conn.query("UPDATE users SET is_email_verified = TRUE, status = 'active' WHERE id = ?", [userId]);
//             }

//             await logActivity(conn, userId, 'system', `OTP_VERIFIED_${purpose.toUpperCase()}`, 'auth', userId, { email }, ip);
//             await conn.commit();
//             return { success: true, message: 'OTP verified successfully.' };
//         } catch (error) {
//             await conn.rollback();
//             throw error;
//         } finally {
//             conn.release();
//         }
//     }

//     async resendOtp(email, purpose, ip) {
//         const conn = await pool.getConnection();
//         try {
//             await conn.beginTransaction();

//             const [userRows] = await conn.query('SELECT id, is_email_verified FROM users WHERE email = ?', [email]);
//             if (userRows.length === 0) {
//                 // Generic response to prevent email enumeration
//                 await conn.commit();
//                 return { success: true, message: 'If the account exists, a new verification code has been sent.' };
//             }
//             const user = userRows[0];

//             if (purpose === 'email_verification' && user.is_email_verified) {
//                 throw new Error('This email address is already verified. Please sign in.');
//             }

//             // Enforce 60-second server-side cooldown
//             const [recentOtps] = await conn.query(
//                 `SELECT created_at FROM otp_codes 
//          WHERE user_id = ? AND purpose = ? 
//          ORDER BY created_at DESC LIMIT 1`,
//                 [user.id, purpose]
//             );

//             if (recentOtps.length > 0) {
//                 const secondsElapsed = (Date.now() - new Date(recentOtps[0].created_at).getTime()) / 1000;
//                 if (secondsElapsed < 60) {
//                     const waitSeconds = Math.ceil(60 - secondsElapsed);
//                     throw new Error(`Please wait ${waitSeconds} seconds before requesting a new code.`);
//                 }
//             }

//             // Invalidate any previous unused OTPs for this purpose
//             await conn.query(
//                 'UPDATE otp_codes SET used = TRUE WHERE user_id = ? AND purpose = ? AND used = FALSE',
//                 [user.id, purpose]
//             );

//             const rawOtp = Math.floor(100000 + Math.random() * 900000).toString();
//             const otpHash = await bcrypt.hash(rawOtp, 10);
//             const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

//             await conn.query(
//                 `INSERT INTO otp_codes (user_id, code_hash, purpose, expires_at) VALUES (?, ?, ?, ?)`,
//                 [user.id, otpHash, purpose, expiresAt]
//             );

//             await sendOtpEmail(email, rawOtp, purpose);
//             await logActivity(conn, user.id, 'system', `OTP_RESENT_${purpose.toUpperCase()}`, 'auth', user.id, { email }, ip);

//             await conn.commit();
//             return { success: true, message: 'A new 6-digit verification code has been sent to your CBSUA email.' };
//         } catch (error) {
//             await conn.rollback();
//             throw error;
//         } finally {
//             conn.release();
//         }
//     }

//     async login(email, password, ip) {
//         const [rows] = await pool.query('SELECT * FROM users WHERE email = ?', [email]);
//         if (rows.length === 0) throw new Error('Invalid email or password.');
//         const user = rows[0];

//         // Verify password first so unauthenticated attackers cannot spam OTP emails
//         const isValid = await bcrypt.compare(password, user.password_hash);
//         if (!isValid) throw new Error('Invalid email or password.');

//         if (user.status === 'archived' || user.status === 'restricted') {
//             throw new Error(`Account is currently ${user.status}. Please contact administrator.`);
//         }

//         // Intercept unverified email after confirming valid password
//         if (!user.is_email_verified) {
//             await pool.query(
//                 "UPDATE otp_codes SET used = TRUE WHERE user_id = ? AND purpose = 'email_verification' AND used = FALSE",
//                 [user.id]
//             );

//             const rawOtp = Math.floor(100000 + Math.random() * 900000).toString();
//             const otpHash = await bcrypt.hash(rawOtp, 10);
//             const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

//             await pool.query(
//                 `INSERT INTO otp_codes (user_id, code_hash, purpose, expires_at) VALUES (?, ?, 'email_verification', ?)`,
//                 [user.id, otpHash, expiresAt]
//             );

//             await sendOtpEmail(user.email, rawOtp, 'email_verification');

//             const err = new Error('Email not verified. A new 6-digit verification code has been sent to your CBSUA inbox.');
//             err.statusCode = 403;
//             err.requiresVerification = true;
//             err.email = user.email;
//             throw err;
//         }

//         const [roleRows] = await pool.query(
//             `SELECT r.name FROM roles r JOIN user_roles ur ON r.id = ur.role_id WHERE ur.user_id = ?`,
//             [user.id]
//         );
//         const roles = roleRows.map((r) => r.name);

//         if (roles.length > 1) {
//             const selectionToken = jwt.sign(
//                 { userId: user.id, email: user.email, roles, purpose: 'role_selection' },
//                 env.JWT_ACCESS_SECRET,
//                 { expiresIn: '5m' }
//             );
//             return {
//                 requiresRoleSelection: true,
//                 selection_token: selectionToken,
//                 availableRoles: roles,
//             };
//         }

//         const activeRole = roles[0] || 'student';
//         return this._generateSessionTokens(user, activeRole, ip);
//     }

//     async selectRole(selectionToken, chosenRole, ip) {
//         let decoded;
//         try {
//             decoded = jwt.verify(selectionToken, env.JWT_ACCESS_SECRET);
//         } catch (err) {
//             throw new Error('Role selection session expired. Please sign in again.');
//         }

//         if (decoded.purpose !== 'role_selection') {
//             throw new Error('Invalid selection token.');
//         }

//         const [userRows] = await pool.query('SELECT * FROM users WHERE id = ?', [decoded.userId]);
//         if (userRows.length === 0 || userRows[0].status !== 'active') {
//             throw new Error('User account is inactive or restricted.');
//         }
//         const user = userRows[0];

//         const [roleRows] = await pool.query(
//             `SELECT r.name FROM roles r JOIN user_roles ur ON r.id = ur.role_id WHERE ur.user_id = ?`,
//             [user.id]
//         );
//         const roles = roleRows.map((r) => r.name);

//         if (!roles.includes(chosenRole)) {
//             throw new Error('User does not possess the requested role.');
//         }

//         return this._generateSessionTokens(user, chosenRole, ip);
//     }

//     async refreshAccessToken(rawRefreshToken, ip) {
//         const [tokenRows] = await pool.query(
//             'SELECT * FROM refresh_tokens WHERE revoked = FALSE AND expires_at > NOW()'
//         );
//         let validTokenRecord = null;
//         for (const t of tokenRows) {
//             if (await bcrypt.compare(rawRefreshToken, t.token_hash)) {
//                 validTokenRecord = t;
//                 break;
//             }
//         }

//         if (!validTokenRecord) throw new Error('Invalid or expired refresh token.');

//         const [userRows] = await pool.query('SELECT * FROM users WHERE id = ?', [validTokenRecord.user_id]);
//         if (userRows.length === 0 || userRows[0].status !== 'active') {
//             throw new Error('User account is inactive or restricted.');
//         }
//         const user = userRows[0];
//         const activeRole = validTokenRecord.active_role || 'student';

//         const [roleRows] = await pool.query(
//             `SELECT r.name FROM roles r JOIN user_roles ur ON r.id = ur.role_id WHERE ur.user_id = ?`,
//             [user.id]
//         );
//         const roles = roleRows.map((r) => r.name);

//         const accessTokenPayload = { userId: user.id, email: user.email, activeRole, roles };
//         const accessToken = jwt.sign(accessTokenPayload, env.JWT_ACCESS_SECRET, { expiresIn: env.JWT_ACCESS_EXPIRES_IN });

//         return { success: true, access_token: accessToken, active_role: activeRole };
//     }

//     async forgotPassword(email, ip) {
//         const conn = await pool.getConnection();
//         try {
//             await conn.beginTransaction();
//             const [userRows] = await conn.query('SELECT id FROM users WHERE email = ?', [email]);
//             if (userRows.length === 0) {
//                 // Return success even if email not found to prevent user enumeration
//                 await conn.commit();
//                 return { message: 'If the email exists, a password reset OTP has been sent.' };
//             }
//             const userId = userRows[0].id;

//             const rawOtp = Math.floor(100000 + Math.random() * 900000).toString();
//             const otpHash = await bcrypt.hash(rawOtp, 10);
//             const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

//             await conn.query(
//                 `INSERT INTO otp_codes (user_id, code_hash, purpose, expires_at) VALUES (?, ?, 'password_reset', ?)`,
//                 [userId, otpHash, expiresAt]
//             );

//             await sendOtpEmail(email, rawOtp, 'password_reset');
//             await logActivity(conn, userId, 'system', 'FORGOT_PASSWORD_REQUEST', 'auth', userId, { email }, ip);

//             await conn.commit();
//             return { message: 'If the email exists, a password reset OTP has been sent.' };
//         } catch (error) {
//             await conn.rollback();
//             throw error;
//         } finally {
//             conn.release();
//         }
//     }

//     async resetPassword(email, code, newPassword, ip) {
//         const conn = await pool.getConnection();
//         try {
//             await conn.beginTransaction();

//             const [userRows] = await conn.query('SELECT id FROM users WHERE email = ?', [email]);
//             if (userRows.length === 0) throw new Error('Invalid password reset request.');
//             const userId = userRows[0].id;

//             const [otpRows] = await conn.query(
//                 `SELECT * FROM otp_codes WHERE user_id = ? AND purpose = 'password_reset' AND used = FALSE AND expires_at > NOW() ORDER BY created_at DESC LIMIT 1`,
//                 [userId]
//             );
//             if (otpRows.length === 0) throw new Error('Invalid or expired password reset OTP.');
//             const otpRecord = otpRows[0];

//             const isValid = await bcrypt.compare(code, otpRecord.code_hash);
//             if (!isValid) throw new Error('Invalid OTP code.');

//             await conn.query('UPDATE otp_codes SET used = TRUE WHERE id = ?', [otpRecord.id]);
//             const newPasswordHash = await bcrypt.hash(newPassword, 12);
//             await conn.query('UPDATE users SET password_hash = ? WHERE id = ?', [newPasswordHash, userId]);

//             // Revoke all existing refresh tokens for security
//             await conn.query('UPDATE refresh_tokens SET revoked = TRUE WHERE user_id = ?', [userId]);

//             await logActivity(conn, userId, 'system', 'PASSWORD_RESET_SUCCESS', 'auth', userId, { email }, ip);
//             await conn.commit();
//             return { success: true, message: 'Password successfully reset. You can now sign in with your new password.' };
//         } catch (error) {
//             await conn.rollback();
//             throw error;
//         } finally {
//             conn.release();
//         }
//     }

//     async logout(rawRefreshToken, userId) {
//         const [tokenRows] = await pool.query(
//             'SELECT id, token_hash FROM refresh_tokens WHERE user_id = ? AND revoked = FALSE',
//             [userId]
//         );
//         for (const t of tokenRows) {
//             if (await bcrypt.compare(rawRefreshToken, t.token_hash)) {
//                 await pool.query('UPDATE refresh_tokens SET revoked = TRUE WHERE id = ?', [t.id]);
//                 break;
//             }
//         }
//         return { success: true, message: 'Successfully logged out.' };
//     }

//     async _generateSessionTokens(user, activeRole, ip) {
//         const [roleRows] = await pool.query(
//             `SELECT r.name FROM roles r JOIN user_roles ur ON r.id = ur.role_id WHERE ur.user_id = ?`,
//             [user.id]
//         );
//         const roles = roleRows.map((r) => r.name);

//         const accessTokenPayload = { userId: user.id, email: user.email, activeRole, roles };
//         const accessToken = jwt.sign(accessTokenPayload, env.JWT_ACCESS_SECRET, { expiresIn: env.JWT_ACCESS_EXPIRES_IN });
//         const rawRefreshToken = crypto.randomBytes(40).toString('hex');
//         const refreshTokenHash = await bcrypt.hash(rawRefreshToken, 10);
//         const refreshExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

//         const conn = await pool.getConnection();
//         try {
//             await conn.query(
//                 `INSERT INTO refresh_tokens (user_id, token_hash, active_role, expires_at) VALUES (?, ?, ?, ?)`,
//                 [user.id, refreshTokenHash, activeRole, refreshExpiresAt]
//             );
//             await logActivity(conn, user.id, activeRole, 'USER_LOGIN', 'auth', user.id, { activeRole }, ip);
//             await conn.commit();
//         } finally {
//             conn.release();
//         }

//         return {
//             success: true,
//             access_token: accessToken,
//             refresh_token: rawRefreshToken,
//             active_role: activeRole,
//             roles,
//             user: {
//                 id: user.id,
//                 first_name: user.first_name,
//                 last_name: user.last_name,
//                 email: user.email,
//             },
//         };
//     }
// }

// module.exports = new AuthService();

const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const pool = require('../config/database');
const env = require('../config/env');
const { sendOtpEmail } = require('../utils/email');
const { logActivity } = require('../utils/logger');

async function recordLog(conn, ...args) {
    if (typeof logActivity === 'function') {
        await logActivity(conn, ...args);
    }
}

class AuthService {
    async signup(data, ip) {
        const conn = await pool.getConnection();
        try {
            await conn.beginTransaction();

            const [existing] = await conn.query('SELECT id FROM users WHERE email = ?', [data.email]);
            if (existing.length > 0) {
                throw new Error('Email is already registered.');
            }

            const passwordHash = await bcrypt.hash(data.password, 12);
            const [userRes] = await conn.query(
                `INSERT INTO users (first_name, last_name, email, password_hash, status)
                 VALUES (?, ?, ?, ?, 'pending')`,
                [data.first_name, data.last_name, data.email, passwordHash]
            );
            const userId = userRes.insertId;

            const [studentRole] = await conn.query("SELECT id FROM roles WHERE name = 'student'");
            await conn.query(
                'INSERT INTO user_roles (user_id, role_id) VALUES (?, ?)',
                [userId, studentRole[0].id]
            );

            const rawOtp = Math.floor(100000 + Math.random() * 900000).toString();
            const otpHash = await bcrypt.hash(rawOtp, 10);
            const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

            await conn.query(
                `INSERT INTO otp_codes (user_id, code_hash, purpose, expires_at)
                 VALUES (?, ?, 'email_verification', ?)`,
                [userId, otpHash, expiresAt]
            );

            await sendOtpEmail(data.email, rawOtp, 'email_verification');
            await recordLog(
                conn,
                userId,
                'student',
                'SIGNUP_SUCCESS',
                'auth',
                userId,
                { email: data.email },
                ip
            );

            await conn.commit();
            return {
                message: 'Signup successful. Please verify your email with the OTP sent to your CBSUA inbox.'
            };
        } catch (error) {
            await conn.rollback();
            throw error;
        } finally {
            conn.release();
        }
    }

    async verifyOtp(email, code, purpose, ip) {
        const conn = await pool.getConnection();
        try {
            await conn.beginTransaction();

            const [userRows] = await conn.query('SELECT id FROM users WHERE email = ?', [email]);
            if (userRows.length === 0) throw new Error('User not found.');
            const userId = userRows[0].id;

            const [otpRows] = await conn.query(
                `SELECT * FROM otp_codes
                 WHERE user_id = ? AND purpose = ? AND used = FALSE AND expires_at > NOW()
                 ORDER BY created_at DESC LIMIT 1`,
                [userId, purpose]
            );

            if (otpRows.length === 0) throw new Error('Invalid or expired OTP code.');
            const otpRecord = otpRows[0];

            const isValid = await bcrypt.compare(code, otpRecord.code_hash);
            if (!isValid) throw new Error('Invalid OTP code.');

            await conn.query('UPDATE otp_codes SET used = TRUE WHERE id = ?', [otpRecord.id]);

            if (purpose === 'email_verification') {
                await conn.query(
                    "UPDATE users SET is_email_verified = TRUE, status = 'active' WHERE id = ?",
                    [userId]
                );
            }

            await recordLog(
                conn,
                userId,
                'system',
                `OTP_VERIFIED_${purpose.toUpperCase()}`,
                'auth',
                userId,
                { email },
                ip
            );
            await conn.commit();
            return { success: true, message: 'OTP verified successfully.' };
        } catch (error) {
            await conn.rollback();
            throw error;
        } finally {
            conn.release();
        }
    }

    async resendOtp(email, purpose, ip) {
        const conn = await pool.getConnection();
        try {
            await conn.beginTransaction();

            const [userRows] = await conn.query(
                'SELECT id, is_email_verified FROM users WHERE email = ?',
                [email]
            );
            if (userRows.length === 0) {
                await conn.commit();
                return {
                    success: true,
                    message: 'If the account exists, a new verification code has been sent.'
                };
            }
            const user = userRows[0];

            if (purpose === 'email_verification' && user.is_email_verified) {
                throw new Error('This email address is already verified. Please sign in.');
            }

            const [recentOtps] = await conn.query(
                `SELECT created_at FROM otp_codes
                 WHERE user_id = ? AND purpose = ?
                 ORDER BY created_at DESC LIMIT 1`,
                [user.id, purpose]
            );

            if (recentOtps.length > 0) {
                const secondsElapsed = (Date.now() - new Date(recentOtps[0].created_at).getTime()) / 1000;
                if (secondsElapsed < 60) {
                    const waitSeconds = Math.ceil(60 - secondsElapsed);
                    throw new Error(`Please wait ${waitSeconds} seconds before requesting a new code.`);
                }
            }

            await conn.query(
                'UPDATE otp_codes SET used = TRUE WHERE user_id = ? AND purpose = ? AND used = FALSE',
                [user.id, purpose]
            );

            const rawOtp = Math.floor(100000 + Math.random() * 900000).toString();
            const otpHash = await bcrypt.hash(rawOtp, 10);
            const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

            await conn.query(
                `INSERT INTO otp_codes (user_id, code_hash, purpose, expires_at)
                 VALUES (?, ?, ?, ?)`,
                [user.id, otpHash, purpose, expiresAt]
            );

            await sendOtpEmail(email, rawOtp, purpose);
            await recordLog(
                conn,
                user.id,
                'system',
                `OTP_RESENT_${purpose.toUpperCase()}`,
                'auth',
                user.id,
                { email },
                ip
            );

            await conn.commit();
            return {
                success: true,
                message: 'A new 6-digit verification code has been sent to your CBSUA email.'
            };
        } catch (error) {
            await conn.rollback();
            throw error;
        } finally {
            conn.release();
        }
    }

    async login(email, password, ip) {
        const [rows] = await pool.query('SELECT * FROM users WHERE email = ?', [email]);
        if (rows.length === 0) throw new Error('Invalid email or password.');
        const user = rows[0];

        const isValid = await bcrypt.compare(password, user.password_hash);
        if (!isValid) throw new Error('Invalid email or password.');

        if (user.status === 'archived' || user.status === 'restricted') {
            throw new Error(`Account is currently ${user.status}. Please contact administrator.`);
        }

        if (!user.is_email_verified) {
            await pool.query(
                "UPDATE otp_codes SET used = TRUE WHERE user_id = ? AND purpose = 'email_verification' AND used = FALSE",
                [user.id]
            );

            const rawOtp = Math.floor(100000 + Math.random() * 900000).toString();
            const otpHash = await bcrypt.hash(rawOtp, 10);
            const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

            await pool.query(
                `INSERT INTO otp_codes (user_id, code_hash, purpose, expires_at)
                 VALUES (?, ?, 'email_verification', ?)`,
                [user.id, otpHash, expiresAt]
            );

            await sendOtpEmail(user.email, rawOtp, 'email_verification');

            const err = new Error(
                'Email not verified. A new 6-digit verification code has been sent to your CBSUA inbox.'
            );
            err.statusCode = 403;
            err.requiresVerification = true;
            err.email = user.email;
            throw err;
        }

        const [roleRows] = await pool.query(
            `SELECT r.name FROM roles r JOIN user_roles ur ON r.id = ur.role_id WHERE ur.user_id = ?`,
            [user.id]
        );
        const roles = roleRows.map((r) => r.name);

        if (roles.length > 1) {
            const selectionToken = jwt.sign(
                { userId: user.id, email: user.email, roles, purpose: 'role_selection' },
                env.JWT_ACCESS_SECRET,
                { expiresIn: '5m' }
            );
            return {
                requiresRoleSelection: true,
                selection_token: selectionToken,
                availableRoles: roles,
            };
        }

        const activeRole = roles[0] || 'student';
        return this._generateSessionTokens(user, activeRole, ip);
    }

    async selectRole(selectionToken, chosenRole, ip) {
        let decoded;
        try {
            decoded = jwt.verify(selectionToken, env.JWT_ACCESS_SECRET);
        } catch (err) {
            throw new Error('Role selection session expired. Please sign in again.');
        }

        if (decoded.purpose !== 'role_selection') {
            throw new Error('Invalid selection token.');
        }

        const [userRows] = await pool.query('SELECT * FROM users WHERE id = ?', [decoded.userId]);
        if (userRows.length === 0 || userRows[0].status !== 'active') {
            throw new Error('User account is inactive or restricted.');
        }
        const user = userRows[0];

        const [roleRows] = await pool.query(
            `SELECT r.name FROM roles r JOIN user_roles ur ON r.id = ur.role_id WHERE ur.user_id = ?`,
            [user.id]
        );
        const roles = roleRows.map((r) => r.name);

        if (!roles.includes(chosenRole)) {
            throw new Error('User does not possess the requested role.');
        }

        return this._generateSessionTokens(user, chosenRole, ip);
    }

    async refreshAccessToken(rawRefreshToken, ip) {
        const [tokenRows] = await pool.query(
            'SELECT * FROM refresh_tokens WHERE revoked = FALSE AND expires_at > NOW()'
        );
        let validTokenRecord = null;
        for (const t of tokenRows) {
            if (await bcrypt.compare(rawRefreshToken, t.token_hash)) {
                validTokenRecord = t;
                break;
            }
        }

        if (!validTokenRecord) throw new Error('Invalid or expired refresh token.');

        const [userRows] = await pool.query('SELECT * FROM users WHERE id = ?', [validTokenRecord.user_id]);
        if (userRows.length === 0 || userRows[0].status !== 'active') {
            throw new Error('User account is inactive or restricted.');
        }
        const user = userRows[0];
        const activeRole = validTokenRecord.active_role || 'student';

        const [roleRows] = await pool.query(
            `SELECT r.name FROM roles r JOIN user_roles ur ON r.id = ur.role_id WHERE ur.user_id = ?`,
            [user.id]
        );
        const roles = roleRows.map((r) => r.name);

        const accessTokenPayload = { userId: user.id, email: user.email, activeRole, roles };
        const accessToken = jwt.sign(
            accessTokenPayload,
            env.JWT_ACCESS_SECRET,
            { expiresIn: env.JWT_ACCESS_EXPIRES_IN }
        );

        await recordLog(
            pool,
            user.id,
            activeRole,
            'TOKEN_REFRESH',
            'auth',
            user.id,
            { activeRole },
            ip
        );

        return { success: true, access_token: accessToken, active_role: activeRole };
    }

    async forgotPassword(email, ip) {
        const conn = await pool.getConnection();
        try {
            await conn.beginTransaction();
            const [userRows] = await conn.query('SELECT id FROM users WHERE email = ?', [email]);
            if (userRows.length === 0) {
                await conn.commit();
                return { message: 'If the email exists, a password reset OTP has been sent.' };
            }
            const userId = userRows[0].id;

            const rawOtp = Math.floor(100000 + Math.random() * 900000).toString();
            const otpHash = await bcrypt.hash(rawOtp, 10);
            const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

            await conn.query(
                `INSERT INTO otp_codes (user_id, code_hash, purpose, expires_at)
                 VALUES (?, ?, 'password_reset', ?)`,
                [userId, otpHash, expiresAt]
            );

            await sendOtpEmail(email, rawOtp, 'password_reset');
            await recordLog(
                conn,
                userId,
                'system',
                'FORGOT_PASSWORD_REQUEST',
                'auth',
                userId,
                { email },
                ip
            );

            await conn.commit();
            return { message: 'If the email exists, a password reset OTP has been sent.' };
        } catch (error) {
            await conn.rollback();
            throw error;
        } finally {
            conn.release();
        }
    }

    async resetPassword(email, code, newPassword, ip) {
        const conn = await pool.getConnection();
        try {
            await conn.beginTransaction();

            const [userRows] = await conn.query('SELECT id FROM users WHERE email = ?', [email]);
            if (userRows.length === 0) throw new Error('Invalid password reset request.');
            const userId = userRows[0].id;

            const [otpRows] = await conn.query(
                `SELECT * FROM otp_codes
                 WHERE user_id = ? AND purpose = 'password_reset' AND used = FALSE AND expires_at > NOW()
                 ORDER BY created_at DESC LIMIT 1`,
                [userId]
            );
            if (otpRows.length === 0) throw new Error('Invalid or expired password reset OTP.');
            const otpRecord = otpRows[0];

            const isValid = await bcrypt.compare(code, otpRecord.code_hash);
            if (!isValid) throw new Error('Invalid OTP code.');

            await conn.query('UPDATE otp_codes SET used = TRUE WHERE id = ?', [otpRecord.id]);
            const newPasswordHash = await bcrypt.hash(newPassword, 12);
            await conn.query('UPDATE users SET password_hash = ? WHERE id = ?', [newPasswordHash, userId]);

            await conn.query('UPDATE refresh_tokens SET revoked = TRUE WHERE user_id = ?', [userId]);

            await recordLog(
                conn,
                userId,
                'system',
                'PASSWORD_RESET_SUCCESS',
                'auth',
                userId,
                { email },
                ip
            );
            await conn.commit();
            return {
                success: true,
                message: 'Password successfully reset. You can now sign in with your new password.'
            };
        } catch (error) {
            await conn.rollback();
            throw error;
        } finally {
            conn.release();
        }
    }

    async logout(rawRefreshToken, userId, roleUsed = 'user', ip = null) {
        let matchedRole = roleUsed;
        if (rawRefreshToken) {
            const [tokenRows] = await pool.query(
                'SELECT id, token_hash, active_role FROM refresh_tokens WHERE user_id = ? AND revoked = FALSE',
                [userId]
            );
            for (const t of tokenRows) {
                if (await bcrypt.compare(rawRefreshToken, t.token_hash)) {
                    if (t.active_role) matchedRole = t.active_role;
                    await pool.query('UPDATE refresh_tokens SET revoked = TRUE WHERE id = ?', [t.id]);
                    break;
                }
            }
        }

        await recordLog(
            pool,
            userId,
            matchedRole,
            'USER_LOGOUT',
            'auth',
            userId,
            { activeRole: matchedRole },
            ip
        );

        return { success: true, message: 'Successfully logged out.' };
    }

    async _generateSessionTokens(user, activeRole, ip) {
        const [roleRows] = await pool.query(
            `SELECT r.name FROM roles r JOIN user_roles ur ON r.id = ur.role_id WHERE ur.user_id = ?`,
            [user.id]
        );
        const roles = roleRows.map((r) => r.name);

        const accessTokenPayload = { userId: user.id, email: user.email, activeRole, roles };
        const accessToken = jwt.sign(
            accessTokenPayload,
            env.JWT_ACCESS_SECRET,
            { expiresIn: env.JWT_ACCESS_EXPIRES_IN }
        );
        const rawRefreshToken = crypto.randomBytes(40).toString('hex');
        const refreshTokenHash = await bcrypt.hash(rawRefreshToken, 10);
        const refreshExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

        const conn = await pool.getConnection();
        try {
            await conn.beginTransaction();
            await conn.query(
                `INSERT INTO refresh_tokens (user_id, token_hash, active_role, expires_at)
                 VALUES (?, ?, ?, ?)`,
                [user.id, refreshTokenHash, activeRole, refreshExpiresAt]
            );
            await recordLog(
                conn,
                user.id,
                activeRole,
                'USER_LOGIN',
                'auth',
                user.id,
                { activeRole },
                ip
            );
            await conn.commit();
        } catch (err) {
            await conn.rollback();
            throw err;
        } finally {
            conn.release();
        }

        return {
            success: true,
            access_token: accessToken,
            refresh_token: rawRefreshToken,
            active_role: activeRole,
            roles,
            user: {
                id: user.id,
                first_name: user.first_name,
                last_name: user.last_name,
                email: user.email,
            },
        };
    }

    async changePassword(userId, { currentPassword, newPassword }, roleUsed = 'admin', ip = null) {
        const uid = Number(userId);
        const conn = await pool.getConnection();

        try {
            await conn.beginTransaction();

            const [rows] = await conn.query(
                'SELECT id, email, password_hash, status FROM users WHERE id = ? FOR UPDATE',
                [uid]
            );
            if (rows.length === 0) {
                throw new Error('User not found.');
            }
            const user = rows[0];

            if (user.status === 'archived' || user.status === 'restricted') {
                throw new Error(`Account is currently ${user.status}.`);
            }

            const isCurrentValid = await bcrypt.compare(currentPassword, user.password_hash);
            if (!isCurrentValid) {
                throw new Error('Current password is incorrect.');
            }

            const isSameAsOld = await bcrypt.compare(newPassword, user.password_hash);
            if (isSameAsOld) {
                throw new Error('New password must be different from your current password.');
            }

            const nextHash = await bcrypt.hash(newPassword, 12);
            await conn.query('UPDATE users SET password_hash = ? WHERE id = ?', [nextHash, uid]);

            // Revoke existing refresh tokens after password change
            await conn.query('UPDATE refresh_tokens SET revoked = TRUE WHERE user_id = ?', [uid]);

            if (typeof logActivity === 'function') {
                await logActivity(
                    conn,
                    uid,
                    roleUsed,
                    'CHANGE_PASSWORD',
                    'auth',
                    uid,
                    { email: user.email },
                    ip
                );
            }

            await conn.commit();
            return {
                success: true,
                message: 'Password changed successfully. Please sign in again on other devices.',
            };
        } catch (err) {
            await conn.rollback();
            throw err;
        } finally {
            conn.release();
        }
    }

    async getProfile(userId, activeRole = 'admin') {
        const uid = Number(userId);
        const [rows] = await pool.query(
            `SELECT u.id, u.first_name, u.last_name, u.email, u.status, u.is_email_verified, u.created_at,
              GROUP_CONCAT(r.name ORDER BY r.name SEPARATOR ',') AS roles_csv
       FROM users u
       LEFT JOIN user_roles ur ON u.id = ur.user_id
       LEFT JOIN roles r ON ur.role_id = r.id
       WHERE u.id = ?
       GROUP BY u.id`,
            [uid]
        );

        if (rows.length === 0) {
            throw new Error('User profile not found.');
        }

        const user = rows[0];
        return {
            id: user.id,
            first_name: user.first_name,
            last_name: user.last_name,
            email: user.email,
            status: user.status,
            is_email_verified: Boolean(user.is_email_verified),
            created_at: user.created_at,
            active_role: activeRole,
            roles: user.roles_csv ? user.roles_csv.split(',') : [],
        };
    }

    async updateProfile(userId, { first_name, last_name }, roleUsed = 'admin', ip = null) {
        const uid = Number(userId);
        const cleanFirst = String(first_name).trim();
        const cleanLast = String(last_name).trim();
        const conn = await pool.getConnection();

        try {
            await conn.beginTransaction();

            const [rows] = await conn.query(
                'SELECT id, first_name, last_name, email, status FROM users WHERE id = ? FOR UPDATE',
                [uid]
            );
            if (rows.length === 0) {
                throw new Error('User not found.');
            }
            const current = rows[0];

            await conn.query(
                'UPDATE users SET first_name = ?, last_name = ? WHERE id = ?',
                [cleanFirst, cleanLast, uid]
            );

            if (typeof logActivity === 'function') {
                await logActivity(
                    conn,
                    uid,
                    roleUsed,
                    'UPDATE_PROFILE',
                    'auth',
                    uid,
                    {
                        previous: { first_name: current.first_name, last_name: current.last_name },
                        updated: { first_name: cleanFirst, last_name: cleanLast },
                    },
                    ip
                );
            }

            await conn.commit();

            const profile = await this.getProfile(uid, roleUsed);
            return {
                success: true,
                message: 'Profile updated successfully.',
                data: profile,
            };
        } catch (err) {
            await conn.rollback();
            throw err;
        } finally {
            conn.release();
        }
    }
}

module.exports = new AuthService();