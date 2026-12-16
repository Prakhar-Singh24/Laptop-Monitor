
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

    // DISK STORAGE ELEMENT
    diskContainer: document.getElementById("diskContainer"),

    // NETWORK ELEMENTS
    downloadSpeed: document.getElementById("downloadSpeed"),
    uploadSpeed: document.getElementById("uploadSpeed"),
    totalDownloaded: document.getElementById("totalDownloaded"),
    totalUploaded: document.getElementById("totalUploaded"),

    // LIVE SCREEN ELEMENTS
    startScreenBtn: document.getElementById("startScreenBtn"),
    stopScreenBtn: document.getElementById("stopScreenBtn"),

    screenPreview: document.getElementById("screenPreview"),
    screenPlaceholder: document.getElementById("screenPlaceholder"),
    screenStatus: document.getElementById("screenStatus"),

    screenPreviewContainer: document.getElementById("screenPreviewContainer"),
    fullscreenBtn: document.getElementById("fullscreenBtn"),
    exitFullscreenBtn: document.getElementById("exitFullscreenBtn"),

    screenQuality: document.getElementById("screenQuality"),
    screenInterval: document.getElementById("screenInterval")
};


// Helper: Update text safely
function setText(element, value) {
    element.textContent = value;
}

// Safely convert values to numbers
function toFiniteNumber(value) {
    if (value === null || value === undefined || value === "") {
        return NaN;
    }

    const number = Number(value);

    return Number.isFinite(number) ? number : NaN;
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

// Send screen settings to server
function sendScreenSettings() {

    const settings = {
        quality: elements.screenQuality.value,
        interval: Number(elements.screenInterval.value)
    };

    socket.emit("screen:settings:update", settings);

    console.log("Screen settings sent:", settings);
}


// ========================================
// FULL SCREEN CONTROLS
// ========================================

function updateFullscreenControls(isFullscreen) {

    elements.fullscreenBtn.style.display =
        isFullscreen ? "none" : "block";

    elements.exitFullscreenBtn.style.display =
        isFullscreen ? "block" : "none";
}


// Enter full screen
elements.fullscreenBtn.addEventListener("click", async () => {

    try {

        if (elements.screenPreviewContainer.requestFullscreen) {

            await elements.screenPreviewContainer.requestFullscreen();

        } else {

            // Mobile browser fallback
            elements.screenPreviewContainer.classList.add("screen-fullscreen");

        }

    } catch (error) {

        // Fallback if native full screen fails
        elements.screenPreviewContainer.classList.add("screen-fullscreen");

    }

    updateFullscreenControls(true);

});


// Exit full screen
elements.exitFullscreenBtn.addEventListener("click", async () => {

    if (document.fullscreenElement) {

        await document.exitFullscreen();

    } else {

        elements.screenPreviewContainer.classList.remove("screen-fullscreen");

    }

    updateFullscreenControls(false);

    resetScreenZoom();

});


// Handle Esc key and browser full screen changes
document.addEventListener("fullscreenchange", () => {

    const isFullscreen =
        document.fullscreenElement === elements.screenPreviewContainer;

    if (!isFullscreen) {
        elements.screenPreviewContainer.classList.remove("screen-fullscreen");
        resetScreenZoom();
    }

    updateFullscreenControls(isFullscreen);

});


// Start screen sharing
elements.startScreenBtn.addEventListener("click", () => {

    sendScreenSettings();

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

    // Release the previous screen image URL
    if (previousScreenURL) {
        URL.revokeObjectURL(previousScreenURL);
        previousScreenURL = null;
    }

    elements.screenPreview.removeAttribute("src");

});


// Update settings whenever dropdown values change
elements.screenQuality.addEventListener("change", sendScreenSettings);

elements.screenInterval.addEventListener("change", sendScreenSettings);


// Receive screen frames
let previousScreenURL = null;


// ========================================
// SCREEN ZOOM CONTROLS
// ========================================

let zoomScale = 1;
let zoomX = 0;
let zoomY = 0;

let initialPinchDistance = 0;
let initialZoomScale = 1;

let lastTouchX = 0;
let lastTouchY = 0;


// Apply zoom and position
function applyScreenZoom() {

    elements.screenPreview.style.transform =
        `translate(${zoomX}px, ${zoomY}px) scale(${zoomScale})`;

}


// Calculate distance between two fingers
function getTouchDistance(touch1, touch2) {

    const dx = touch2.clientX - touch1.clientX;
    const dy = touch2.clientY - touch1.clientY;

    return Math.sqrt(dx * dx + dy * dy);

}


// Handle touch start
elements.screenPreview.addEventListener("touchstart", (event) => {

    if (event.touches.length === 2) {

        initialPinchDistance = getTouchDistance(
            event.touches[0],
            event.touches[1]
        );

        initialZoomScale = zoomScale;

    } else if (event.touches.length === 1 && zoomScale > 1) {

        lastTouchX = event.touches[0].clientX;
        lastTouchY = event.touches[0].clientY;

    }

}, { passive: true });


// Handle pinch and drag
elements.screenPreview.addEventListener("touchmove", (event) => {

    if (event.touches.length === 2) {

        event.preventDefault();

        const currentDistance = getTouchDistance(
            event.touches[0],
            event.touches[1]
        );

        zoomScale = Math.max(
            1,
            Math.min(
                4,
                initialZoomScale *
                (currentDistance / initialPinchDistance)
            )
        );

        if (zoomScale === 1) {
            zoomX = 0;
            zoomY = 0;
        }

        applyScreenZoom();

    } else if (event.touches.length === 1 && zoomScale > 1) {

        event.preventDefault();

        const touch = event.touches[0];

        zoomX += touch.clientX - lastTouchX;
        zoomY += touch.clientY - lastTouchY;

        lastTouchX = touch.clientX;
        lastTouchY = touch.clientY;

        applyScreenZoom();

    }

}, { passive: false });


// Reset zoom when leaving full screen
function resetScreenZoom() {

    zoomScale = 1;
    zoomX = 0;
    zoomY = 0;

    applyScreenZoom();

}


socket.on("screen:frame", (imageBuffer) => {

    const blob = new Blob(
        [imageBuffer],
        { type: "image/jpeg" }
    );

    const imageURL = URL.createObjectURL(blob);

    elements.screenPreview.src = imageURL;

    elements.screenPreview.style.display = "block";
    elements.screenPlaceholder.style.display = "none";

    elements.fullscreenBtn.style.display = "block";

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
    const cpu = toFiniteNumber(stats.cpu?.usage);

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
    const ram = toFiniteNumber(stats.ram?.usage);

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

    // DISK STORAGE
    updateDiskInfo(stats.disks || []);

    // NETWORK MONITORING
    updateNetworkInfo(stats.network || {});

    // LAST UPDATED
    setText(
        elements.lastUpdated,
        "Last Updated: " + (stats.timestamp || "Unknown")
    );

}


// Update process table
function updateProcessTable(processes) {

    if (!Array.isArray(processes)) {
        processes = [];
    }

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


// Update disk storage information
function updateDiskInfo(disks) {

    if (!Array.isArray(disks)) {
        disks = [];
    }

    elements.diskContainer.replaceChildren();

    if (!disks.length) {

        const message = document.createElement("p");

        message.textContent = "No disk information available";
        message.className = "disk-placeholder";

        elements.diskContainer.appendChild(message);

        return;
    }

    disks.forEach(disk => {

        const card = document.createElement("div");
        card.className = "disk-card";

        const heading = document.createElement("h3");
        heading.textContent = disk.mount || disk.filesystem || "Disk";

        const details = document.createElement("div");
        details.className = "disk-details";

        const used = document.createElement("span");
        used.textContent = `Used: ${disk.used} GB`;

        const total = document.createElement("span");
        total.textContent = `Total: ${disk.total} GB`;

        details.append(used, total);

        const progressContainer = document.createElement("div");
        progressContainer.className = "disk-progress";

        const progressBar = document.createElement("div");
        progressBar.className = "disk-progress-bar";

        const usage = Number(disk.usage);

        if (Number.isFinite(usage)) {
            progressBar.style.width =
                Math.max(0, Math.min(100, usage)) + "%";
        }

        progressContainer.appendChild(progressBar);

        const available = document.createElement("p");
        available.className = "disk-available";

        available.textContent =
            `Available: ${disk.available} GB | Usage: ${disk.usage}%`;

        card.append(
            heading,
            details,
            progressContainer,
            available
        );

        elements.diskContainer.appendChild(card);

    });

}



// Update network information
function updateNetworkInfo(network) {

    const download = toFiniteNumber(network.downloadSpeed);
    const upload = toFiniteNumber(network.uploadSpeed);

    const downloaded = toFiniteNumber(network.downloaded);
    const uploaded = toFiniteNumber(network.uploaded);

    elements.downloadSpeed.textContent =
        Number.isFinite(download)
            ? download.toFixed(2) + " KB/s"
            : "-- KB/s";

    elements.uploadSpeed.textContent =
        Number.isFinite(upload)
            ? upload.toFixed(2) + " KB/s"
            : "-- KB/s";

    elements.totalDownloaded.textContent =
        Number.isFinite(downloaded)
            ? downloaded.toFixed(3) + " GB"
            : "-- GB";

    elements.totalUploaded.textContent =
        Number.isFinite(uploaded)
            ? uploaded.toFixed(3) + " GB"
            : "-- GB";

}


// Format process metrics
function formatMetric(value) {

    const number = Number(value);

    return Number.isFinite(number)
        ? number.toFixed(2) + "%"
        : "--";
}


console.log("Laptop Monitor Dashboard Initialized!");
