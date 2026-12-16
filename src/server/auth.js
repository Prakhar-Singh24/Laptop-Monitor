
const crypto = require("crypto");

const SESSION_DURATION = 30 * 24 * 60 * 60 * 1000;

// Generate cryptographically secure random tokens
function generateToken() {
    return crypto.randomBytes(32).toString("hex");
}

// Hash tokens before storing them
function hashToken(token) {
    return crypto
        .createHash("sha256")
        .update(token)
        .digest("hex");
}

// Compare secrets safely
function safeCompare(value1, value2) {
    if (
        typeof value1 !== "string" ||
        typeof value2 !== "string"
    ) {
        return false;
    }

    const first = Buffer.from(value1);
    const second = Buffer.from(value2);

    if (first.length !== second.length) {
        return false;
    }

    return crypto.timingSafeEqual(first, second);
}

// Create a signed admin session
function createAdminSession() {
    const payload = Buffer.from(
        JSON.stringify({
            role: "admin",
            expiresAt: Date.now() + SESSION_DURATION
        })
    ).toString("base64url");

    const signature = crypto
        .createHmac("sha256", process.env.SESSION_SECRET)
        .update(payload)
        .digest("hex");

    return `${payload}.${signature}`;
}

// Verify an admin session
function verifyAdminSession(token) {
    if (!token || !process.env.SESSION_SECRET) {
        return false;
    }

    const parts = token.split(".");

    if (parts.length !== 2) {
        return false;
    }

    const [payload, signature] = parts;

    const expectedSignature = crypto
        .createHmac("sha256", process.env.SESSION_SECRET)
        .update(payload)
        .digest("hex");

    if (!safeCompare(signature, expectedSignature)) {
        return false;
    }

    try {
        const data = JSON.parse(
            Buffer.from(payload, "base64url").toString("utf8")
        );

        return (
            data.role === "admin" &&
            Number.isFinite(data.expiresAt) &&
            data.expiresAt > Date.now()
        );
    } catch {
        return false;
    }
}

// Cookie configuration
function getCookieOptions(req) {
    return {
        httpOnly: true,
        secure: req.secure,
        sameSite: "lax",
        path: "/",
        maxAge: SESSION_DURATION
    };
}

module.exports = {
    generateToken,
    hashToken,
    safeCompare,
    createAdminSession,
    verifyAdminSession,
    getCookieOptions,
    SESSION_DURATION
};
