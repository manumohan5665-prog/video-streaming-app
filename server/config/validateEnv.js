const validateEnv = () => {
    const requiredVariables = [
        "MONGO_URI",
        "JWT_SECRET",
        "JWT_EXPIRE",
    ];

    const missingVariables = requiredVariables.filter(
        (key) => !process.env[key]?.trim()
    );

    if (missingVariables.length > 0) {
        throw new Error(
            `Missing environment variables: ${missingVariables.join(", ")}`
        );
    }

    // Validate JWT secret length
    if (process.env.JWT_SECRET.length < 64) {
        throw new Error(
            "JWT_SECRET must contain at least 64 characters"
        );
    }

    // Validate configured JWT expiration
    const allowedExpirations = /^\d+[smhd]$/;

    if (
        !allowedExpirations.test(process.env.JWT_EXPIRE) ||
        parseInt(process.env.JWT_EXPIRE, 10) <= 0
    ) {
        throw new Error("Invalid JWT_EXPIRE format");
    }

    // Validate port
    const port = Number(process.env.PORT || 5000);

    if (
        !Number.isInteger(port) ||
        port < 1 ||
        port > 65535
    ) {
        throw new Error("Invalid PORT configuration");
    }

    console.log("Environment variables validated successfully!");
};

module.exports = validateEnv;