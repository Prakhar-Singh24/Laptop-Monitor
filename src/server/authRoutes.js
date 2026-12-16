
const express = require("express");
const router = express.Router();

const {
    createAdminSession,
    verifyAdminSession,
    safeCompare,
    getCookieOptions,
    SESSION_DURATION
} = require("./auth");

const {
    checkLoginLimit,
    recordFailedAttempt,
    resetLoginAttempts
} = require("./loginRateLimiter");

const {
    createDeviceRequest,
    approveDevice,
    rejectDevice,
    verifyDeviceSession,
    removeDevice,
    getDeviceLists
} = require("./deviceManager");

const {
    readStore
} = require("./deviceStore");

const {
    hashToken
} = require("./auth");

const ADMIN_COOKIE = "admin_session";
const DEVICE_COOKIE = "device_session";

// Read a cookie from the request
function getCookie(req, name) {
    const cookies = req.headers.cookie || "";

    const cookie = cookies
        .split(";")
        .map(item => item.trim())
        .find(item => item.startsWith(name + "="));

    return cookie
        ? decodeURIComponent(cookie.substring(name.length + 1))
        : null;
}

// Admin authentication middleware
function requireAdmin(req, res, next) {
    const token = getCookie(req, ADMIN_COOKIE);

    if (!verifyAdminSession(token)) {
        return res.status(401).json({
            success: false,
            message: "Admin authentication required"
        });
    }

    next();
}

// Admin login with rate limiting
router.post("/admin/login", (req, res) => {
    const ip = req.ip || req.socket.remoteAddress || "unknown";

    // Check login limits
    const limit = checkLoginLimit(ip);

    if (limit.blocked) {
        const minutes = Math.ceil(
            limit.remainingTime / 60000
        );

        return res.status(429).json({
            success: false,
            message: `Too many login attempts. Try again in ${minutes} minute(s).`
        });
    }

    const { password } = req.body || {};

    // Validate password
    if (
        !process.env.ADMIN_PASSWORD ||
        !safeCompare(password, process.env.ADMIN_PASSWORD)
    ) {
        recordFailedAttempt(ip);

        return res.status(401).json({
            success: false,
            message: "Invalid admin password"
        });
    }

    // Reset attempts after successful login
    resetLoginAttempts(ip);

    const token = createAdminSession();

    res.cookie(
        ADMIN_COOKIE,
        token,
        {
            ...getCookieOptions(req),
            maxAge: SESSION_DURATION
        }
    );

    return res.json({
        success: true,
        message: "Admin login successful"
    });
});

// CSRF protection for admin actions
router.use("/admin", (req, res, next) => {
    // Allow read-only requests
    if (["GET", "HEAD", "OPTIONS"].includes(req.method)) {
        return next();
    }

    const origin = req.get("Origin");
    const host = req.get("host");

    if (!origin || !host) {
        return res.status(403).json({
            success: false,
            message: "Request blocked: missing origin information"
        });
    }

    try {
        const originUrl = new URL(origin);

        if (
            originUrl.host !== host ||
            originUrl.protocol !== `${req.protocol}:`
        ) {
            return res.status(403).json({
                success: false,
                message: "Request blocked: invalid origin"
            });
        }
    } catch (error) {
        return res.status(403).json({
            success: false,
            message: "Request blocked: invalid origin"
        });
    }

    next();
});

// Request device approval
router.post("/device/request", (req, res) => {
    try {
        const { deviceId, name } = req.body;

        if (
            typeof deviceId !== "string" ||
            deviceId.length < 10 ||
            deviceId.length > 100
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid device ID"
            });
        }

        const result = createDeviceRequest({
            deviceId,
            name,
            userAgent: req.headers["user-agent"]
        });

        if (result.token) {
            res.cookie(
                DEVICE_COOKIE,
                result.token,
                {
                    ...getCookieOptions(req),
                    maxAge: SESSION_DURATION
                }
            );
        }

        res.json({
            success: true,
            status: result.status,
            message: "Device approval requested"
        });

    } catch (error) {
        console.error("Device request error:", error.message);

        res.status(500).json({
            success: false,
            message: "Unable to request device approval"
        });
    }
});

// Check current authentication status
router.get("/status", (req, res) => {
    const adminToken = getCookie(req, ADMIN_COOKIE);

    if (verifyAdminSession(adminToken)) {
        return res.json({
            authenticated: true,
            role: "admin"
        });
    }

    const deviceToken = getCookie(req, DEVICE_COOKIE);

    if (!deviceToken) {
        return res.json({
            authenticated: false,
            status: "not_requested"
        });
    }

    const tokenHash = hashToken(deviceToken);
    const store = readStore();

    const approved = store.approved.find(
        device => device.tokenHash === tokenHash
    );

    if (approved && approved.expiresAt > Date.now()) {
        verifyDeviceSession(deviceToken);

        return res.json({
            authenticated: true,
            role: "device",
            device: {
                name: approved.name
            }
        });
    }

    const pending = store.pending.find(
        device => device.tokenHash === tokenHash
    );

    if (pending) {
        return res.json({
            authenticated: false,
            status: "pending"
        });
    }

    return res.json({
        authenticated: false,
        status: "revoked"
    });
});

// Admin-only device management
router.get("/admin/devices", requireAdmin, (req, res) => {
    res.json({
        success: true,
        devices: getDeviceLists()
    });
});

// Approve a device
router.post(
    "/admin/devices/:requestId/approve",
    requireAdmin,
    (req, res) => {
        const success = approveDevice(req.params.requestId);

        if (!success) {
            return res.status(404).json({
                success: false,
                message: "Pending request not found"
            });
        }

        res.json({
            success: true,
            message: "Device approved"
        });
    }
);

// Reject a device
router.post(
    "/admin/devices/:requestId/reject",
    requireAdmin,
    (req, res) => {
        const success = rejectDevice(req.params.requestId);

        if (!success) {
            return res.status(404).json({
                success: false,
                message: "Pending request not found"
            });
        }

        res.json({
            success: true,
            message: "Device request rejected"
        });
    }
);

// Remove an approved device
router.delete("/admin/devices/:deviceId", requireAdmin, (req, res) => {
    const removed = removeDevice(req.params.deviceId);

    if (!removed) {
        return res.status(404).json({
            success: false,
            message: "Device not found"
        });
    }

    // Immediately disconnect the removed device
    const io = req.app.get("io");

    for (const socket of io.sockets.sockets.values()) {
        if (
            socket.data.role === "device" &&
            socket.data.device?.deviceId === req.params.deviceId
        ) {
            socket.disconnect(true);
        }
    }

    return res.json({
        success: true,
        message: "Device removed and access revoked successfully"
    });
});

// Admin logout
router.post("/admin/logout", requireAdmin, (req, res) => {
    res.clearCookie(ADMIN_COOKIE, {
        ...getCookieOptions(req),
        maxAge: undefined
    });

    res.json({
        success: true,
        message: "Admin logged out"
    });
});

module.exports = router;
