require("dotenv").config();

const screenshot = require("screenshot-desktop");

const { io } = require("socket.io-client");

const { execFile } = require("child_process");
const { promisify } = require("util");

const execFileAsync = promisify(execFile);

const si = require("systeminformation");
const { getTopProcesses } = require("./processMonitor");

// Connect Laptop Agent to Backend
const socket = io("http://localhost:3000", {
    auth: {
        agentToken: process.env.AGENT_TOKEN
    },
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 2000
});

socket.on("connect", () => {
    console.log("Connected to Laptop Monitor Server!");

    socket.emit("agent:register", {
        device: "My Laptop"
    });
});

socket.on("disconnect", (reason) => {
    console.log("Server disconnected:", reason);
});

socket.on("connect_error", (error) => {
    console.log("Connection error:", error.message);
});


// ========================================
// LIVE SCREEN STREAMING
// ========================================

let screenStreaming = false;
let screenCaptureRunning = false;

// Default screen settings
let screenSettings = {
    quality: "medium",
    interval: 250
};

// Receive updated settings from server
socket.on("screen:settings:update", (settings) => {

    if (!settings) return;

    const validQualities = ["low", "medium", "high"];
    const validIntervals = [250, 500, 1000, 2000];

    if (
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

    console.log("Screen settings updated:", screenSettings);

});


// Start screen streaming
async function startScreenStreaming() {

    if (screenStreaming) return;

    screenStreaming = true;

    console.log("Screen streaming started!");

    while (screenStreaming && socket.connected) {

        const frameStart = Date.now();

        if (!screenCaptureRunning) {

            screenCaptureRunning = true;

            try {

                const qualitySettings = {
                    low: 40,
                    medium: 65,
                    high: 85
                };

                const imageBuffer = await screenshot({
                    format: "jpg",
                    quality: qualitySettings[screenSettings.quality]
                });

                if (screenStreaming && socket.connected) {
                    socket.volatile.emit("screen:frame", imageBuffer);
                }

            } catch (error) {

                console.error("Screen capture error:", error.message);

            } finally {

                screenCaptureRunning = false;

            }

        }

        const elapsed = Date.now() - frameStart;
        const remainingTime = Math.max(
            0,
            screenSettings.interval - elapsed
        );

        if (remainingTime > 0) {
            await new Promise(resolve =>
                setTimeout(resolve, remainingTime)
            );
        }

    }

    console.log("Screen streaming stopped!");

}


// Receive start command
socket.on("screen:stream:start", () => {
    startScreenStreaming();
});


// Receive stop command
socket.on("screen:stream:stop", () => {
    screenStreaming = false;
});


// Stop streaming if server disconnects
socket.on("disconnect", () => {
    screenStreaming = false;
});


// Get battery information
async function getBatteryInfo() {
    try {
        const battery = await si.battery();

        if (battery.hasBattery) {
            return {
                available: true,
                percentage: battery.percent,
                charging: battery.isCharging,
                pluggedIn: battery.acConnected
            };
        }

        // Windows PowerShell fallback
        const command = `
            $b = Get-CimInstance Win32_Battery
            if ($b) {
                $b | Select-Object EstimatedChargeRemaining, BatteryStatus |
                ConvertTo-Json -Compress
            }
        `;

        const { stdout } = await execFileAsync(
            "powershell.exe",
            ["-NoProfile", "-Command", command]
        );

        if (!stdout.trim()) {
            return {
                available: false,
                percentage: null,
                charging: false,
                pluggedIn: null
            };
        }

        const data = JSON.parse(stdout);

        return {
            available: true,
            percentage: data.EstimatedChargeRemaining,

            charging: [6, 7, 8, 9, 11].includes(data.BatteryStatus),

            // BatteryStatus 2 means unknown.
            // Do not assume it means AC connected.
            pluggedIn: [2, 6, 7, 8, 9].includes(data.BatteryStatus)
        };

    } catch (error) {
        console.error("Battery error:", error.message);

        return {
            available: false,
            percentage: null,
            charging: false,
            pluggedIn: null
        };
    }
}


// Fetch complete laptop information
async function getSystemStats() {
    try {
        const [cpu, load, memory, battery, processes, disks, networkStats] =
            await Promise.all([
                si.cpu(),
                si.currentLoad(),
                si.mem(),
                getBatteryInfo(),
                getTopProcesses(),
                si.fsSize(),
                si.networkStats()
            ]);

        const cpuUsage = load.currentLoad;
        const ramUsage = (memory.used / memory.total) * 100;

        // NETWORK INFORMATION

        const networkInterfaces = Array.isArray(networkStats)
            ? networkStats
            : [networkStats];

        const activeInterfaces = networkInterfaces.filter(
            network => network && network.operstate === "up"
        );

        const totalDownloadSpeed = activeInterfaces.reduce(
            (total, network) => total + (network.rx_sec || 0),
            0
        );

        const totalUploadSpeed = activeInterfaces.reduce(
            (total, network) => total + (network.tx_sec || 0),
            0
        );

        const totalDownloaded = activeInterfaces.reduce(
            (total, network) => total + (network.rx_bytes || 0),
            0
        );

        const totalUploaded = activeInterfaces.reduce(
            (total, network) => total + (network.tx_bytes || 0),
            0
        );


        return {
            processor: cpu.brand,
            cores: cpu.cores,

            cpu: {
                usage: Number(cpuUsage.toFixed(2))
            },

            ram: {
                total: (memory.total / (1024 ** 3)).toFixed(2),
                used: (memory.used / (1024 ** 3)).toFixed(2),
                available: (memory.available / (1024 ** 3)).toFixed(2),
                usage: Number(ramUsage.toFixed(2))
            },

            // Use the result returned by getBatteryInfo()
            battery,

            processes,

            // DISK INFORMATION
            disks: disks.map(disk => ({
                filesystem: disk.fs,
                mount: disk.mount,
                type: disk.type,
                total: (disk.size / (1024 ** 3)).toFixed(2),
                used: (disk.used / (1024 ** 3)).toFixed(2),
                available: (disk.available / (1024 ** 3)).toFixed(2),
                usage: Number(disk.use.toFixed(2))
            })),

            // NETWORK INFORMATION
            network: {
                downloadSpeed: Number(
                    (totalDownloadSpeed / 1024).toFixed(2)
                ),

                uploadSpeed: Number(
                    (totalUploadSpeed / 1024).toFixed(2)
                ),

                downloaded: Number(
                    (totalDownloaded / (1024 ** 3)).toFixed(3)
                ),

                uploaded: Number(
                    (totalUploaded / (1024 ** 3)).toFixed(3)
                )
            },

            timestamp: new Date().toLocaleString()
        };

    } catch (error) {
        console.error("Monitoring error:", error.message);
        return null;
    }
}


// Display laptop information
async function startMonitoring() {
    console.log("Laptop Monitor Started!");

    while (true) {
        const stats = await getSystemStats();

        if (stats) {

            // Send laptop information to backend
            if (socket.connected) {
                socket.emit("system:update", stats);
            }

            console.clear();

            console.log("=================================");
            console.log("       LAPTOP MONITOR v1.0");
            console.log("=================================");

            console.log("\nPROCESSOR");
            console.log("Model:", stats.processor);
            console.log("Cores:", stats.cores);
            console.log("CPU Usage:", stats.cpu.usage + "%");

            console.log("\nMEMORY");
            console.log("Total:", stats.ram.total + " GB");
            console.log("Used:", stats.ram.used + " GB");
            console.log("Available:", stats.ram.available + " GB");
            console.log("RAM Usage:", stats.ram.usage + "%");

            console.log("\nBATTERY");

            if (stats.battery.available) {
                console.log(
                    "Percentage:",
                    stats.battery.percentage + "%"
                );

                console.log(
                    "Charging:",
                    stats.battery.charging === null
                        ? "Unknown"
                        : stats.battery.charging ? "Yes" : "No"
                );

                console.log(
                    "AC Connected:",
                    stats.battery.pluggedIn === null
                        ? "Unknown"
                        : stats.battery.pluggedIn ? "Yes" : "No"
                );
            } else {
                console.log("Battery information unavailable");
            }

            console.log("\nTOP 10 PROCESSES");

            console.table(stats.processes);

            console.log("\nLast Updated:", stats.timestamp);
            console.log("\nMonitoring is running...");
        }

        await new Promise(resolve => setTimeout(resolve, 3000));
    }
}

startMonitoring();
