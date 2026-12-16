
const crypto = require("crypto");

const {
    readStore,
    writeStore
} = require("./deviceStore");

const {
    generateToken,
    hashToken
} = require("./auth");

const DEVICE_INACTIVITY_DAYS = 15;
const DEVICE_INACTIVITY_DURATION =
    DEVICE_INACTIVITY_DAYS * 24 * 60 * 60 * 1000;

// Create a new device access request

function createDeviceRequest({ deviceId, name, userAgent }) {
    if (!deviceId || typeof deviceId !== "string") {
        throw new Error("Invalid device ID");
    }

    const store = readStore();

    // Check whether this device already has a pending request
    const existing = store.pending.find(
        device => device.deviceId === deviceId
    );

    if (existing) {
        // Generate a fresh token so the browser can recover its session
        const token = generateToken();

        existing.tokenHash = hashToken(token);
        existing.requestedAt = new Date().toISOString();

        writeStore(store);

        return {
            requestId: existing.requestId,
            token,
            status: "pending"
        };
    }

    const token = generateToken();

    const request = {
        requestId: crypto.randomUUID(),
        deviceId,
        name: String(name || "Unknown Device").slice(0, 80),
        userAgent: String(userAgent || "Unknown").slice(0, 300),
        tokenHash: hashToken(token),
        requestedAt: new Date().toISOString()
    };

    store.pending.push(request);
    writeStore(store);

    return {
        requestId: request.requestId,
        token,
        status: "pending"
    };
}


// Approve a device request
function approveDevice(requestId) {
    const store = readStore();

    const index = store.pending.findIndex(
        device => device.requestId === requestId
    );

    if (index === -1) {
        return false;
    }

    const request = store.pending[index];
    const now = Date.now();

    const approvedDevice = {
        ...request,
        approvedAt: new Date(now).toISOString(),
        lastSeenAt: new Date(now).toISOString(),
        expiresAt: now + DEVICE_INACTIVITY_DURATION
    };

    delete approvedDevice.requestedAt;

    store.pending.splice(index, 1);
    store.approved.push(approvedDevice);

    writeStore(store);

    return true;
}

// Reject a pending request
function rejectDevice(requestId) {
    const store = readStore();

    const previousLength = store.pending.length;

    store.pending = store.pending.filter(
        device => device.requestId !== requestId
    );

    if (store.pending.length === previousLength) {
        return false;
    }

    writeStore(store);
    return true;
}

// Verify a device session
function verifyDeviceSession(token) {
    if (!token) return null;

    const store = readStore();
    const tokenHash = hashToken(token);

    const device = store.approved.find(
        item => item.tokenHash === tokenHash
    );

    if (!device) return null;

    const now = Date.now();

    // Check last successful activity
    const lastActivity = new Date(
        device.lastSeenAt || device.approvedAt
    ).getTime();

    // Revoke access if inactive for 15 days
    if (
        !Number.isFinite(lastActivity) ||
        now - lastActivity >= DEVICE_INACTIVITY_DURATION
    ) {
        return null;
    }

    // Reset inactivity countdown
    device.lastSeenAt = new Date(now).toISOString();
    device.expiresAt = now + DEVICE_INACTIVITY_DURATION;

    writeStore(store);

    return {
        deviceId: device.deviceId,
        name: device.name
    };
}

// Remove an approved device and revoke its access
function removeDevice(deviceId) {
    const store = readStore();

    const previousLength = store.approved.length;

    store.approved = store.approved.filter(
        device => device.deviceId !== deviceId
    );

    if (store.approved.length === previousLength) {
        return false;
    }

    writeStore(store);
    return true;
}

// Return device lists without exposing authentication tokens
function getDeviceLists() {
    const store = readStore();

    return {
        pending: store.pending.map(device => ({
            requestId: device.requestId,
            deviceId: device.deviceId,
            name: device.name,
            userAgent: device.userAgent,
            requestedAt: device.requestedAt
        })),

        approved: store.approved.map(device => ({
            deviceId: device.deviceId,
            name: device.name,
            userAgent: device.userAgent,
            approvedAt: device.approvedAt,
            lastSeenAt: device.lastSeenAt,
            expiresAt: device.expiresAt
        }))
    };
}

// Remove devices inactive for the configured duration
function cleanupExpiredDevices(activeDeviceIds = []) {
    const store = readStore();
    const now = Date.now();

    const originalCount = store.approved.length;

    store.approved = store.approved.filter(device => {
        const lastActivity = new Date(
            device.lastSeenAt || device.approvedAt
        ).getTime();

        return (
            activeDeviceIds.includes(device.deviceId) ||
            (
                Number.isFinite(lastActivity) &&
                now - lastActivity < DEVICE_INACTIVITY_DURATION
            )
        );
    });

    const removedCount = originalCount - store.approved.length;

    if (removedCount > 0) {
        writeStore(store);
        console.log(`${removedCount} inactive device(s) revoked.`);
    }

    return removedCount;
}

// Update the last activity time of a device
function updateDeviceLastSeen(deviceId) {
    const store = readStore();

    const device = store.approved.find(
        item => item.deviceId === deviceId
    );

    if (!device) return false;

    const now = Date.now();

    device.lastSeenAt = new Date(now).toISOString();
    device.expiresAt = now + DEVICE_INACTIVITY_DURATION;

    writeStore(store);

    return true;
}

module.exports = {
    createDeviceRequest,
    approveDevice,
    rejectDevice,
    verifyDeviceSession,
    removeDevice,
    getDeviceLists,
    cleanupExpiredDevices,
    updateDeviceLastSeen
};
