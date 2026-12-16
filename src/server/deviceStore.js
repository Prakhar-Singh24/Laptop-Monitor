
const fs = require("fs");
const path = require("path");

const DATA_DIR = path.join(__dirname, "../../data");
const DATA_FILE = path.join(DATA_DIR, "devices.json");

// Ensure storage exists
function initializeStore() {
    if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
    }

    if (!fs.existsSync(DATA_FILE)) {
        fs.writeFileSync(
            DATA_FILE,
            JSON.stringify({
                pending: [],
                approved: []
            }, null, 4)
        );
    }
}

// Read device records
function readStore() {
    initializeStore();

    try {
        const content = fs.readFileSync(DATA_FILE, "utf8");
        const data = JSON.parse(content);

        return {
            pending: Array.isArray(data.pending) ? data.pending : [],
            approved: Array.isArray(data.approved) ? data.approved : []
        };
    } catch (error) {
        throw new Error("Unable to read device storage: " + error.message);
    }
}

// Save device records
function writeStore(data) {
    initializeStore();

    const temporaryFile = DATA_FILE + ".tmp";

    fs.writeFileSync(
        temporaryFile,
        JSON.stringify(data, null, 4)
    );

    fs.renameSync(temporaryFile, DATA_FILE);
}

module.exports = {
    initializeStore,
    readStore,
    writeStore
};
