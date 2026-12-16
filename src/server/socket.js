
const {
    verifyAdminSession,
    safeCompare
} = require("./auth");

const {
    verifyDeviceSession,
    updateDeviceLastSeen
} = require("./deviceManager");

function getCookie(cookieHeader, name) {
    if (!cookieHeader) return null;

    const cookie = cookieHeader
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

function setupSocket(io) {

    let latestScreenFrame = null;

    let screenSettings = {
        quality: "medium",
        interval: 1000
    };

    // Authenticate every Socket.IO connection
    io.use((socket, next) => {
        const agentToken = socket.handshake.auth?.agentToken;

        // Laptop agent authentication
        if (
            process.env.AGENT_TOKEN &&
            safeCompare(agentToken, process.env.AGENT_TOKEN)
        ) {
            socket.data.role = "agent";
            return next();
        }

        // Dashboard/admin authentication through cookies
        const cookieHeader = socket.handshake.headers.cookie;

        const adminToken = getCookie(
            cookieHeader,
            "admin_session"
        );

        if (verifyAdminSession(adminToken)) {
            socket.data.role = "admin";
            return next();
        }

        const deviceToken = getCookie(
            cookieHeader,
            "device_session"
        );

        const device = verifyDeviceSession(deviceToken);

        if (device) {
            socket.data.role = "device";
            socket.data.device = device;
            return next();
        }

        return next(new Error("Unauthorized connection"));
    });

    io.on("connection", (socket) => {

        const role = socket.data.role;

        console.log("\nAuthenticated client connected!");
        console.log("Socket ID:", socket.id);
        console.log("Role:", role);

        // Automatically assign the correct room
        if (role === "agent") {
            socket.join("laptop-agent");

            console.log("Laptop Agent Connected");

            socket.emit(
                "screen:settings:update",
                screenSettings
            );
        }

        if (role === "device" || role === "admin") {
            socket.join("dashboard");

            console.log("Dashboard Device Connected");
        }

        // Agent registration
        socket.on("agent:register", (data) => {
            if (role !== "agent") return;

            console.log("Laptop Agent Registered");
            console.log(
                "Device:",
                data?.device || "Unknown"
            );
        });

        // Receive laptop system information
        socket.on("system:update", (data) => {
            if (role !== "agent") return;

            io.to("dashboard").emit(
                "system:update",
                data
            );
        });

        // Receive screen frames
        socket.on("screen:frame", (imageBuffer) => {
            if (role !== "agent") return;

            latestScreenFrame = imageBuffer;

            io.to("dashboard").volatile.emit(
                "screen:frame",
                imageBuffer
            );
        });

        // Dashboard screen settings
        socket.on("screen:settings:update", (settings) => {
            if (
                role !== "device" &&
                role !== "admin"
            ) return;

            const validQualities = [
                "low",
                "medium",
                "high"
            ];

            const validIntervals = [
                250,
                500,
                1000,
                2000
            ];

            if (
                !settings ||
                !validQualities.includes(settings.quality) ||
                !validIntervals.includes(Number(settings.interval))
            ) {
                console.log("Invalid screen settings received");
                return;
            }

            screenSettings = {
                quality: settings.quality,
                interval: Number(settings.interval)
            };

            io.to("laptop-agent").emit(
                "screen:settings:update",
                screenSettings
            );

            console.log(
                "Screen settings updated:",
                screenSettings
            );
        });

        // Start screen streaming
        socket.on("screen:stream:start", () => {
            if (
                role !== "device" &&
                role !== "admin"
            ) return;

            io.to("laptop-agent").emit(
                "screen:stream:start"
            );

            console.log("Screen streaming requested");
        });

        // Stop screen streaming
        socket.on("screen:stream:stop", () => {
            if (
                role !== "device" &&
                role !== "admin"
            ) return;

            io.to("laptop-agent").emit(
                "screen:stream:stop"
            );

            console.log("Screen streaming stopped");
        });

        // Send the latest screen frame to a newly connected dashboard
        if (
            (role === "device" || role === "admin") &&
            latestScreenFrame
        ) {
            socket.emit("screen:frame", latestScreenFrame);
        }

        socket.on("disconnect", (reason) => {
            console.log("Client disconnected:", socket.id);
            console.log("Reason:", reason);

            if (role === "device" && socket.data.device?.deviceId) {
                const deviceId = socket.data.device.deviceId;

                // Check whether another connection from this device is active
                const anotherConnectionExists = Array.from(
                    io.sockets.sockets.values()
                ).some(
                    client =>
                        client.data.role === "device" &&
                        client.data.device?.deviceId === deviceId
                );

                // Start inactivity countdown only when fully disconnected
                if (!anotherConnectionExists) {
                    updateDeviceLastSeen(deviceId);
                    console.log("Device inactivity timer updated:", deviceId);
                }
            }
        });
    });
}

module.exports = setupSocket;
