const readline = require('readline');
const bcrypt = require('bcryptjs');
const pool = require('../src/config/database');

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const ask = (q) => new Promise((resolve) => rl.question(q, (ans) => resolve(ans.trim())));

async function createAdmin() {
    try {
        console.log('\n=== AWE-PFRUMS Admin Account Setup ===');
        const firstName = await ask('First Name: ');
        const lastName = await ask('Last Name: ');
        const email = (await ask('Email (@cbsua.edu.ph): ')).toLowerCase();
        const password = await ask('Password (min 8 chars): ');

        if (!firstName || !lastName) throw new Error('First and last name are required.');
        if (!email.endsWith('@cbsua.edu.ph')) throw new Error('Email must end with @cbsua.edu.ph.');
        if (password.length < 8) throw new Error('Password must be at least 8 characters.');

        const conn = await pool.getConnection();
        try {
            await conn.beginTransaction();

            const [adminRoleRows] = await conn.query("SELECT id FROM roles WHERE name = 'admin'");
            const adminRoleId = adminRoleRows[0].id;

            const [existingUsers] = await conn.query('SELECT id FROM users WHERE email = ?', [email]);
            let userId;

            if (existingUsers.length > 0) {
                userId = existingUsers[0].id;
                await conn.query(
                    "UPDATE users SET status = 'active', is_email_verified = TRUE WHERE id = ?",
                    [userId]
                );
                console.log(`ℹ️ Existing user found (ID: ${userId}). Granting Admin role...`);
            } else {
                const passwordHash = await bcrypt.hash(password, 12);
                const [insertRes] = await conn.query(
                    `INSERT INTO users (first_name, last_name, email, password_hash, status, is_email_verified)
           VALUES (?, ?, ?, ?, 'active', TRUE)`,
                    [firstName, lastName, email, passwordHash]
                );
                userId = insertRes.insertId;
            }

            await conn.query(
                'INSERT IGNORE INTO user_roles (user_id, role_id) VALUES (?, ?)',
                [userId, adminRoleId]
            );

            await conn.query(
                `INSERT INTO activity_logs (user_id, role_used, action, module, target_id, details)
         VALUES (?, 'system', 'ADMIN_CREATED_CLI', 'users', ?, ?)`,
                [userId, userId, JSON.stringify({ email })]
            );

            await conn.commit();
            console.log(`✅ Admin account ready for ${email} (User ID: ${userId}).\n`);
        } catch (err) {
            await conn.rollback();
            throw err;
        } finally {
            conn.release();
        }
    } catch (error) {
        console.error('❌ Error:', error.message);
    } finally {
        rl.close();
        await pool.end();
    }
}

createAdmin();