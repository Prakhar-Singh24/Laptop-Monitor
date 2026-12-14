
const si = require("systeminformation");

// Get currently running processes
async function getTopProcesses() {
    try {
        const result = await si.processes();

        // Sort processes by CPU usage
        const processes = result.list
            .sort((a, b) => b.cpu - a.cpu)
            .slice(0, 10);

        return processes.map(process => ({
            pid: process.pid,
            name: process.name,
            cpu: Number(process.cpu.toFixed(2)),
            memory: Number(process.mem.toFixed(2))
        }));

    } catch (error) {
        console.error("Process monitoring error:", error.message);
        return [];
    }
}

module.exports = { getTopProcesses };
