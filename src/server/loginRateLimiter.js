
const fs = require("fs");
const path = require("path");

const DATA_DIR = path.join(__dirname, "../../data");
const DATA_FILE = path.join(DATA_DIR, "loginAttempts.json");

const MAX_ATTEMPTS = 5;
const LOCK_DURATION = 15 * 60 * 1000;

// Read persistent login-attempt data
function readAttempts() {
    if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
    }

    if (!fs.existsSync(DATA_FILE)) {
        writeAttempts({
            ipAttempts: {},
            adminAttempts: {
                count: 0,
                lockedUntil: null
            }
        });
    }

    try {
        const data = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));

        return {
            ipAttempts: data.ipAttempts || {},
            adminAttempts: data.adminAttempts || {
                count: 0,
                lockedUntil: null
            }
        };
    } catch (error) {
        throw new Error("Unable to read login attempts: " + error.message);
    }
}

// Write data safely
function writeAttempts(data) {
    if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
    }

    const tempFile = DATA_FILE + ".tmp";

    fs.writeFileSync(tempFile, JSON.stringify(data, null, 4));
    fs.renameSync(tempFile, DATA_FILE);
}

// Check whether login is currently blocked
function checkLoginLimit(ip) {
    const data = readAttempts();
    const now = Date.now();
    let changed = false;

    // Reset expired admin-wide lockout
    if (
        data.adminAttempts.lockedUntil &&
        data.adminAttempts.lockedUntil <= now
    ) {
        data.adminAttempts = {
            count: 0,
            lockedUntil: null
        };

        changed = true;
    }

    // Reset expired IP-specific lockout
    const ipData = data.ipAttempts[ip];

    if (ipData?.lockedUntil && ipData.lockedUntil <= now) {
        delete data.ipAttempts[ip];
        changed = true;
    }

    if (changed) {
        writeAttempts(data);
    }

    // Check admin-wide lockout
    const adminLockedUntil = data.adminAttempts.lockedUntil;

    if (adminLockedUntil && adminLockedUntil > now) {
        return {
            blocked: true,
            reason: "admin",
            remainingTime: adminLockedUntil - now
        };
    }

    // Check IP-specific lockout
    const currentIpData = data.ipAttempts[ip];

    if (currentIpData && currentIpData.lockedUntil > now) {
        return {
            blocked: true,
            reason: "ip",
            remainingTime: currentIpData.lockedUntil - now
        };
    }

    return { blocked: false };
}

// Record a failed login attempt
function recordFailedAttempt(ip) {
    const data = readAttempts();
    const now = Date.now();

    // Update IP-based attempts
    let ipData = data.ipAttempts[ip];

    if (!ipData || now - ipData.firstAttemptAt > LOCK_DURATION) {
        ipData = {
            count: 0,
            firstAttemptAt: now,
            lockedUntil: null
        };
    }

    ipData.count++;

    if (ipData.count >= MAX_ATTEMPTS) {
        ipData.lockedUntil = now + LOCK_DURATION;
    }

    data.ipAttempts[ip] = ipData;

    // Update shared admin-account attempts
    data.adminAttempts.count++;

    if (data.adminAttempts.count >= MAX_ATTEMPTS) {
        data.adminAttempts.lockedUntil = now + LOCK_DURATION;
    }

    writeAttempts(data);
}

// Reset counters after successful login
function resetLoginAttempts(ip) {
    const data = readAttempts();

    data.adminAttempts = {
        count: 0,
        lockedUntil: null
    };

    delete data.ipAttempts[ip];

    writeAttempts(data);
}

module.exports = {
    checkLoginLimit,
    recordFailedAttempt,
    resetLoginAttempts
};
