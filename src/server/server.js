
const express = require("express");
const http = require("http");
const cors = require("cors");
const dotenv = require("dotenv");
const os = require("os");

const { Server } = require("socket.io");
const setupSocket = require("./socket");

// Load environment variables
dotenv.config();

// Initialize Express
const app = express();

app.use(express.static("public"));

// Create HTTP server
const server = http.createServer(app);

// Initialize Socket.IO
const io = new Server(server, {
    cors: {
        origin: "*",
        methods: ["GET", "POST"]
    }
});

// Middleware
app.use(cors());
app.use(express.json());

// Basic health-check route
app.get("/", (req, res) => {

    res.json({
        application: "Laptop Monitor",
        version: "1.0.0",
        status: "Running",
        socket: "Enabled"
    });

});

// Initialize Socket.IO handlers
setupSocket(io);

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

    addresses.forEach((item) => {
        console.log(
            `${item.interface}: http://${item.address}:${PORT}`
        );
    });

    console.log("\nSocket.IO is ready!");
    console.log("=================================");

});
