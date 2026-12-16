
const express = require("express");
const http = require("http");
const dotenv = require("dotenv");

const os = require("os");
const path = require("path");

const validateConfig = require("../config/config");

const { Server } = require("socket.io");
const setupSocket = require("./socket");

const authRoutes = require("./authRoutes");

const {
    verifyAdminSession
} = require("./auth");

const {
    verifyDeviceSession,
    cleanupExpiredDevices,
    updateDeviceLastSeen
} = require("./deviceManager");

dotenv.config();
validateConfig();

const app = express();

// Basic HTTP security headers
app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("X-XSS-Protection", "0");
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");

    next();
});

app.set("trust proxy", 1);

const server = http.createServer(app);

const io = new Server(server);

app.set("io", io);

// Public assets, but no automatic index.html serving
app.use(express.json());

const PUBLIC_DIR = path.join(__dirname, "../../public");

// Protect direct access to the dashboard HTML (index.html)
app.get("/index.html", (req, res) => {
    const adminToken = getCookie(req, "admin_session");
    const deviceToken = getCookie(req, "device_session");

    const isAdmin = verifyAdminSession(adminToken);
    const isApprovedDevice = verifyDeviceSession(deviceToken);

    if (!isAdmin && !isApprovedDevice) {
        return res.redirect("/login");
    }

    res.sendFile(path.join(PUBLIC_DIR, "index.html"));
});

app.use(express.static(PUBLIC_DIR, { index: false }));

// Authentication routes
app.use("/api/auth", authRoutes);

// Read authentication cookies
function getCookie(req, name) {
    const cookies = req.headers.cookie || "";

    const cookie = cookies
        .split(";")
        .map(item => item.trim())
        .find(item => item.startsWith(name + "="));

    if (!cookie) return null;

    try {
        return decodeURIComponent(
            cookie.substring(name.length + 1)
        );
    } catch {
        return null;
    }
}

// Dashboard access
app.get("/", (req, res) => {
    const adminToken = getCookie(req, "admin_session");
    const deviceToken = getCookie(req, "device_session");

    const isAdmin = verifyAdminSession(adminToken);
    const isApprovedDevice = verifyDeviceSession(deviceToken);

    if (!isAdmin && !isApprovedDevice) {
        return res.redirect("/login");
    }

    res.sendFile(path.join(PUBLIC_DIR, "index.html"));
});

// Login page
app.get("/login", (req, res) => {
    res.sendFile(path.join(PUBLIC_DIR, "login.html"));
});

// Admin page
app.get("/admin", (req, res) => {
    res.sendFile(path.join(PUBLIC_DIR, "admin.html"));
});

// Health check
app.get("/api/health", (req, res) => {
    res.json({
        application: "Laptop Monitor",
        version: "1.0.0",
        status: "Running",
        socket: "Enabled"
    });
});

// Initialize Socket.IO
setupSocket(io);

// Automatically revoke devices inactive for 15 days
function runDeviceCleanup() {
    const activeDeviceIds = Array.from(
        io.sockets.sockets.values()
    )
        .filter(socket =>
            socket.data.role === "device" &&
            socket.data.device?.deviceId
        )
        .map(socket => socket.data.device.deviceId);

    const removedCount = cleanupExpiredDevices(activeDeviceIds);

    if (removedCount > 0) {
        console.log(
            `Automatically revoked ${removedCount} inactive device(s).`
        );
    }
}

// Update activity timestamp of connected devices every minute
function updateActiveDevices() {
    const activeDeviceIds = new Set(
        Array.from(io.sockets.sockets.values())
            .filter(socket =>
                socket.data.role === "device" &&
                socket.data.device?.deviceId
            )
            .map(socket => socket.data.device.deviceId)
    );

    activeDeviceIds.forEach(deviceId => {
        updateDeviceLastSeen(deviceId);
    });
}

// Run heartbeat every minute
setInterval(updateActiveDevices, 60 * 1000);

// Delay cleanup to allow previously connected devices to reconnect
setTimeout(() => {
    runDeviceCleanup();
    console.log("Device inactivity cleanup initialized.");
}, 60 * 1000);

// Repeat cleanup every hour
setInterval(runDeviceCleanup, 60 * 60 * 1000);

// Server port
const PORT = process.env.PORT || 3000;

// Detect network IPv4 addresses
function getNetworkAddresses() {
    const interfaces = os.networkInterfaces();
    const addresses = [];

    for (const [name, details] of Object.entries(interfaces)) {
        for (const detail of details || []) {
            if (
                detail.family === "IPv4" &&
                !detail.internal &&
                !detail.address.startsWith("169.254.")
            ) {
                addresses.push({
                    interface: name,
                    address: detail.address
                });
            }
        }
    }

    return addresses;
}

// Start server
server.listen(PORT, "0.0.0.0", () => {
    console.log("=================================");
    console.log("       LAPTOP MONITOR v1.0");
    console.log("=================================");

    console.log(`Server running on port ${PORT}`);
    console.log(`Local URL: http://localhost:${PORT}`);

    const addresses = getNetworkAddresses();

    console.log("\nNetwork Access URLs:");

    if (addresses.length === 0) {
        console.log("No active network IPv4 address found.");
    }

    addresses.forEach(item => {
        console.log(
            `${item.interface}: http://${item.address}:${PORT}`
        );
    });

    console.log("\nSocket.IO is ready!");
    console.log("=================================");

});
