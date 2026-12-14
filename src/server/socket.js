
function setupSocket(io) {

    let latestScreenFrame = null;

    io.on("connection", (socket) => {

        console.log("\nNew client connected!");
        console.log("Socket ID:", socket.id);

        // Identify the connected device
        socket.on("agent:register", (data) => {

            socket.join("laptop-agent");

            console.log("Laptop Agent Registered");
            console.log("Device:", data.device || "Unknown");

        });

        // Receive live laptop information
        socket.on("system:update", (data) => {

            console.log("Laptop data received");

            io.to("dashboard").emit("system:update", data);

        });

        // Receive screen frames from laptop
        socket.on("screen:frame", (imageBuffer) => {

            latestScreenFrame = imageBuffer;

            // Forward frame to dashboard clients
            io.to("dashboard").emit("screen:frame", imageBuffer);

        });

        // Dashboard connection
        socket.on("dashboard:join", () => {

            socket.join("dashboard");

            console.log("Dashboard connected:", socket.id);

            // Send latest available screen frame
            if (latestScreenFrame) {

                socket.emit("screen:frame", latestScreenFrame);

            }

        });

        // Start screen streaming
        socket.on("screen:stream:start", () => {

            io.to("laptop-agent").emit("screen:stream:start");

            console.log("Screen streaming requested");

        });

        // Stop screen streaming
        socket.on("screen:stream:stop", () => {

            io.to("laptop-agent").emit("screen:stream:stop");

            console.log("Screen streaming stopped");

        });

        // Handle disconnection
        socket.on("disconnect", (reason) => {

            console.log("Client disconnected:", socket.id);
            console.log("Reason:", reason);

        });

    });

}

module.exports = setupSocket;
