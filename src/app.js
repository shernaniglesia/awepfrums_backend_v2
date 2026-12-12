require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const rateLimit = require('express-rate-limit');

const { notFound, errorHandler } = require("./middleware/errorHandler")

const authRoutes = require('./routes/auth.routes');
const dashboardRoutes = require('./routes/dashboard.routes');
const userRoutes = require('./routes/user.routes');
const roomRoutes = require('./routes/room.routes');
const roomReservationRoutes = require('./routes/roomReservation.routes');
const equipmentRoutes = require('./routes/equipment.routes');
const equipmentReservationRoutes = require('./routes/equipmentReservation.routes');
const semesterRoutes = require('./routes/semester.routes');
const subjectRoutes = require('./routes/subject.routes');
const yearSectionRoutes = require('./routes/yearSection.routes');
const scheduleRoutes = require('./routes/schedule.routes');
const scheduleChangeRequestRoutes = require('./routes/scheduleChangeRequest.routes');
const activityLogRoutes = require('./routes/activityLog.routes');
const notificationRoutes = require('./routes/notification.routes');


const app = express();

app.disable('x-powered-by');
app.use(helmet());
app.use(cors({
    origin: process.env.ALLOWED_ORIGIN, 
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'],
    credentials: true
}));
app.use(compression());
app.use(express.json({ limit: "10kb" }));
app.use(express.urlencoded({ extended: true, limit: "10kb" }));

// Rate Limiter
const limiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 1000, // limit each IP to 100 requests per windowMs
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, message: 'Too many requests from this IP, please try again later.' },
});

app.use('/api/', limiter);

// Health check
app.get('/health', (req, res) => {
    res.status(200).json({ 
        status: 'UP', 
        timezone: process.env.TZ, 
        timestamp: new Date().toISOString() 
    });
});

app.use('/api/auth', authRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/users', userRoutes);
app.use('/api/rooms', roomRoutes);
app.use('/api/room-reservations', roomReservationRoutes);
app.use('/api/equipments', equipmentRoutes);
app.use('/api/equipment-reservations', equipmentReservationRoutes);
app.use('/api/semesters', semesterRoutes);
app.use('/api/subjects', subjectRoutes);
app.use('/api/year-sections', yearSectionRoutes);
app.use('/api/schedules', scheduleRoutes);
app.use('/api/schedule-change-requests', scheduleChangeRequestRoutes);
app.use('/api/activity-logs', activityLogRoutes);
app.use('/api/notifications', notificationRoutes);

app.use(notFound);
app.use(errorHandler);

module.exports = app;