const express = require("express");
const dotenv = require("dotenv");
const cors = require("cors");
const helmet = require("helmet");
const mongoose = require("mongoose");

const connectDB = require("./config/db");
const authRoutes = require("./routes/authRoutes");

// Load environment variables
dotenv.config();

// Initialize Express
const app = express();

// Middleware
app.use(helmet());

app.use(
    cors({
        origin: "http://localhost:5173",
    })
);

app.use(express.json());

// Authentication routes
app.use("/api/auth", authRoutes);

// Test route
app.get("/", (req, res) => {
    res.status(200).json({
        success: true,
        message: "Vidtube API is running!",
    });
});

// Database health-check route
app.get("/api/health", async (req, res) => {
    try {
        await mongoose.connection.db.admin().ping();

        return res.status(200).json({
            success: true,
            message: "Vidtube API is healthy",
            database: "Connected",
            uptime: process.uptime(),
            timestamp: new Date().toISOString(),
        });
    } catch (error) {
        return res.status(503).json({
            success: false,
            message: "Database unavailable",
            database: "Disconnected or unreachable",
        });
    }
});

// Server port
const PORT = process.env.PORT || 5000;

// Connect database and start server
const startServer = async () => {
    await connectDB();

    // Ensure the unique email index is ready
    await mongoose.model("User").init();

    app.listen(PORT, () => {
        console.log(`Vidtube server running on port ${PORT}`);
    });
};

startServer().catch((error) => {
    console.error("Server startup failed:", error.name);
    process.exit(1);
});