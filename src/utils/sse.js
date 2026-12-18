const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET || 'your-secret-key';

class SseHub {
    constructor() {
        // Map<number, Set<import('express').Response>>
        this.clients = new Map();
    }

    addClient(userId, res) {
        const uid = Number(userId);
        if (!this.clients.has(uid)) {
            this.clients.set(uid, new Set());
        }
        this.clients.get(uid).add(res);
    }

    removeClient(userId, res) {
        const uid = Number(userId);
        const set = this.clients.get(uid);
        if (!set) return;
        set.delete(res);
        if (set.size === 0) {
            this.clients.delete(uid);
        }
    }

    sendToUser(userId, payload) {
        const uid = Number(userId);
        const sockets = this.clients.get(uid);
        if (!sockets || sockets.size === 0) return;

        const eventName = payload?.event || 'notification';
        const dataStr = JSON.stringify(payload?.notification || payload);

        for (const res of sockets) {
            try {
                res.write(`event: ${eventName}\n`);
                res.write(`data: ${dataStr}\n\n`);
            } catch (_) {
                this.removeClient(uid, res);
            }
        }
    }

    verifyStreamToken(token) {
        if (!token || typeof token !== 'string') {
            throw new Error('Missing stream token.');
        }
        return jwt.verify(token, JWT_SECRET);
    }
}

module.exports = new SseHub();