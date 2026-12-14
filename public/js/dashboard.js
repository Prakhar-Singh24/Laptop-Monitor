
// ========================================
// LAPTOP MONITOR v1.0
// Live Dashboard Integration
// ========================================

// Connect to our Express + Socket.IO server
const socket = io();

// DOM elements
const elements = {
    connectionStatus: document.getElementById("connectionStatus"),
    connectionDot: document.getElementById("connectionDot"),

    lastUpdated: document.getElementById("lastUpdated"),

    cpuUsage: document.getElementById("cpuUsage"),
    cpuBar: document.getElementById("cpuBar"),
    processorName: document.getElementById("processorName"),

    ramUsage: document.getElementById("ramUsage"),
    ramBar: document.getElementById("ramBar"),
    ramDetails: document.getElementById("ramDetails"),

    batteryPercentage: document.getElementById("batteryPercentage"),
    batteryStatus: document.getElementById("batteryStatus"),

    coreCount: document.getElementById("coreCount"),
    cpuModel: document.getElementById("cpuModel"),

    processTable: document.getElementById("processTable"),

    // LIVE SCREEN ELEMENTS
    startScreenBtn: document.getElementById("startScreenBtn"),
    stopScreenBtn: document.getElementById("stopScreenBtn"),

    screenPreview: document.getElementById("screenPreview"),
    screenPlaceholder: document.getElementById("screenPlaceholder"),
    screenStatus: document.getElementById("screenStatus")
};


// Helper: Update text safely
function setText(element, value) {
    element.textContent = value;
}


// Helper: Update progress bars
function updateProgressBar(element, percentage) {
    const value = Number(percentage);

    if (!Number.isFinite(value)) return;

    const safeValue = Math.max(0, Math.min(100, value));

    element.style.width = safeValue + "%";
}


// Connection established
socket.on("connect", () => {

    console.log("Dashboard connected!");

    setText(
        elements.connectionStatus,
        "Connected"
    );

    elements.connectionDot.className = "connected";

    // Join dashboard room on backend
    socket.emit("dashboard:join");

});


// Connection lost
socket.on("disconnect", () => {

    console.log("Dashboard disconnected!");

    setText(
        elements.connectionStatus,
        "Disconnected"
    );

    elements.connectionDot.className = "disconnected";

});


// Connection error
socket.on("connect_error", (error) => {

    console.error("Connection error:", error.message);

    setText(
        elements.connectionStatus,
        "Connection Error"
    );

    elements.connectionDot.className = "disconnected";

});


// Receive live laptop information
socket.on("system:update", (stats) => {

    console.log("Live laptop data received:", stats);

    updateDashboard(stats);

});


// ========================================
// LIVE SCREEN MONITORING
// ========================================

// Start screen sharing
elements.startScreenBtn.addEventListener("click", () => {

    socket.emit("screen:stream:start");

    elements.startScreenBtn.disabled = true;
    elements.stopScreenBtn.disabled = false;

    setText(
        elements.screenStatus,
        "Connecting to laptop screen..."
    );

});


// Stop screen sharing
elements.stopScreenBtn.addEventListener("click", () => {

    socket.emit("screen:stream:stop");

    elements.startScreenBtn.disabled = false;
    elements.stopScreenBtn.disabled = true;

    setText(
        elements.screenStatus,
        "Screen sharing stopped."
    );

    elements.screenPreview.style.display = "none";
    elements.screenPlaceholder.style.display = "block";

});


// Receive screen frames
let previousScreenURL = null;

socket.on("screen:frame", (imageBuffer) => {

    const blob = new Blob(
        [imageBuffer],
        { type: "image/jpeg" }
    );

    const imageURL = URL.createObjectURL(blob);

    elements.screenPreview.src = imageURL;

    elements.screenPreview.style.display = "block";
    elements.screenPlaceholder.style.display = "none";

    setText(
        elements.screenStatus,
        "Screen sharing is active."
    );

    if (previousScreenURL) {
        URL.revokeObjectURL(previousScreenURL);
    }

    previousScreenURL = imageURL;

});


// Update dashboard UI
function updateDashboard(stats) {

    if (!stats) return;

    // CPU INFORMATION
    const cpu = Number(stats.cpu?.usage);

    if (Number.isFinite(cpu)) {

        setText(
            elements.cpuUsage,
            cpu.toFixed(2) + "%"
        );

        updateProgressBar(
            elements.cpuBar,
            cpu
        );
    }

    setText(
        elements.processorName,
        stats.processor || "Unknown Processor"
    );


    // RAM INFORMATION
    const ram = Number(stats.ram?.usage);

    if (Number.isFinite(ram)) {

        setText(
            elements.ramUsage,
            ram.toFixed(2) + "%"
        );

        updateProgressBar(
            elements.ramBar,
            ram
        );
    }

    setText(
        elements.ramDetails,
        `${stats.ram?.used ?? "--"} GB / ${stats.ram?.total ?? "--"} GB`
    );


    // BATTERY INFORMATION
    if (stats.battery?.available) {

        setText(
            elements.batteryPercentage,
            stats.battery.percentage + "%"
        );

        let batteryMessage = stats.battery.charging
            ? "Charging"
            : "Not Charging";

        if (stats.battery.pluggedIn) {
            batteryMessage += " | AC Connected";
        }

        setText(
            elements.batteryStatus,
            batteryMessage
        );

    } else {

        setText(elements.batteryPercentage, "N/A");

        setText(
            elements.batteryStatus,
            "Battery information unavailable"
        );
    }


    // PROCESSOR CORES
    setText(
        elements.coreCount,
        stats.cores ?? "--"
    );

    setText(
        elements.cpuModel,
        stats.processor || "--"
    );


    // TOP PROCESSES
    updateProcessTable(stats.processes || []);


    // LAST UPDATED
    setText(
        elements.lastUpdated,
        "Last Updated: " + (stats.timestamp || "Unknown")
    );

}


// Update process table
function updateProcessTable(processes) {

    elements.processTable.replaceChildren();

    if (!processes.length) {

        const row = document.createElement("tr");
        const cell = document.createElement("td");

        cell.colSpan = 4;
        cell.textContent = "No process information available";

        row.appendChild(cell);
        elements.processTable.appendChild(row);

        return;
    }

    processes.forEach(process => {

        const row = document.createElement("tr");

        const values = [
            process.name || "Unknown",
            process.pid ?? "--",
            formatMetric(process.cpu),
            formatMetric(process.memory)
        ];

        values.forEach(value => {

            const cell = document.createElement("td");

            cell.textContent = value;

            row.appendChild(cell);

        });

        elements.processTable.appendChild(row);

    });

}


// Format process metrics
function formatMetric(value) {

    const number = Number(value);

    return Number.isFinite(number)
        ? number.toFixed(2) + "%"
        : "--";
}


console.log("Laptop Monitor Dashboard Initialized!");
