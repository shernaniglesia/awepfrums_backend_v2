const nodemailer = require('nodemailer');
const env = require('../config/env');

const transporter = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_PORT === 465,
    auth: {
        user: env.SMTP_USER,
        pass: env.SMTP_PASS,
    },
});

async function sendEmail({ to, subject, html }) {
    try {
        const info = await transporter.sendMail({
            from: env.SMTP_FROM,
            to,
            subject,
            html,
        });
        return info;
    } catch (error) {
        console.error('❌ Error sending email:', error);
        throw new Error('Failed to send email notification.');
    }
}

async function sendOtpEmail(toEmail, otpCode, purpose) {
    const titles = {
        login_2fa: 'Login Verification Code',
        email_verification: 'Verify Your CBSUA Email',
        password_reset: 'Password Reset Code',
    };

    const title = titles[purpose] || 'Security Code';
    const html = `
    <div style="font-family: Arial, sans-serif; padding: 20px; color: #333;">
      <h2 style="color: #0d9488;">AWE-PFRUMS Security Notification</h2>
      <p>Hello,</p>
      <p>Your one-time verification code for <strong>${title}</strong> is:</p>
      <div style="font-size: 28px; font-weight: bold; letter-spacing: 4px; color: #0f766e; margin: 20px 0;">
        ${otpCode}
      </div>
      <p>This code will expire in 10 minutes. If you did not request this, please secure your account immediately.</p>
      <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 20px 0;" />
      <p style="font-size: 12px; color: #6b7280;">CBSUA Physical Facilities Resource Utilization and Management System</p>
    </div>
  `;

    await sendEmail({ to: toEmail, subject: `[AWE-PFRUMS] ${title}`, html });
}

module.exports = { sendEmail, sendOtpEmail };