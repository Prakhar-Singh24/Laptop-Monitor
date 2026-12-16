const requiredVariables = [
    "ADMIN_PASSWORD",
    "SESSION_SECRET",
    "AGENT_TOKEN"
];

function validateConfig() {
    const errors = [];

    for (const variable of requiredVariables) {
        const value = process.env[variable];

        if (!value || !value.trim()) {
            errors.push(`${variable} is missing.`);
        }
    }

    if (
        process.env.SESSION_SECRET &&
        process.env.SESSION_SECRET.length < 32
    ) {
        errors.push("SESSION_SECRET must be at least 32 characters.");
    }

    if (
        process.env.AGENT_TOKEN &&
        process.env.AGENT_TOKEN.length < 32
    ) {
        errors.push("AGENT_TOKEN must be at least 32 characters.");
    }

    if (
        process.env.SESSION_SECRET &&
        process.env.AGENT_TOKEN &&
        process.env.SESSION_SECRET === process.env.AGENT_TOKEN
    ) {
        errors.push("SESSION_SECRET and AGENT_TOKEN must be different.");
    }

    if (errors.length > 0) {
        console.error("Configuration errors:");
        errors.forEach(error => console.error("- " + error));
        process.exit(1);
    }

    console.log("Security configuration validated successfully.");
}

module.exports = validateConfig;