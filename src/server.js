// src/server.js
const app = require('./app');
const env = require('./config/env');
const pool = require('./config/database');

async function startServer() {
    try {
        await pool.query('SELECT 1');
        console.log('✅ Connected to MySQL database successfully.');

        app.listen(env.PORT, () => {
            console.log(`🚀 AWE-PFRUMS Server running on port ${env.PORT} in ${env.NODE_ENV} mode.`);
            console.log(`🕒 Timezone enforced: ${process.env.TZ}`);
        });
    } catch (error) {
        console.error('❌ Failed to start server due to database connection error:', error.message);
        process.exit(1);
    }
}

startServer();