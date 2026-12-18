const mysql = require('mysql2/promise');
const env = require('./env');

const pool = mysql.createPool({
    host: env.DB_HOST,
    port: env.DB_PORT,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    database: env.DB_NAME,
    timezone: '+08:00',
    dateStrings: ['DATE', 'TIME'],
    waitForConnections: true,
    connectionLimit: 15,
    queueLimit: 0,
    ssl: {
        rejectUnauthorized: true
    }
});

pool.on('connection', (connection) => {
    connection.query("SET time_zone = '+08:00'");
});

module.exports = pool;