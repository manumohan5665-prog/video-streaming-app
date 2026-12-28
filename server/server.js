const express = require("express");
const dotenv = require("dotenv");
const cors = require("cors");
const helmet = require("helmet");
const mongoose = require("mongoose");

const connectDB = require("./config/db");

const authRoutes = require("./routes/authRoutes");
const videoRoutes = require("./routes/videoRoutes");
const userRoutes = require("./routes/userRoutes");
const playlistRoutes = require("./routes/playlistRoutes");

const validateEnv = require("./config/validateEnv");
const Video = require("./models/Video");
const Like = require("./models/Like");
const Favorite = require("./models/Favorite");
const WatchLater = require("./models/WatchLater");
const WatchHistory = require("./models/WatchHistory");
const Playlist = require("./models/Playlist");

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

// Playlist writes authenticate and set private headers before parsing JSON.
app.use("/api/playlists", playlistRoutes);

app.use(express.json());

// Authentication routes
app.use("/api/auth", authRoutes);

// Video management routes
app.use("/api/videos", videoRoutes);

// User management routes
app.use("/api/users", userRoutes);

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
    // Validate environment variables
    validateEnv();

    // Connect to MongoDB Atlas
    await connectDB();

    // Initialize models and indexes
    await Promise.all([
        mongoose.model("User").init(),
        Video.init(),
        Like.init(),
        Favorite.init(),
        WatchLater.init(),
        WatchHistory.init(),
        Playlist.init(),
    ]);

    console.log(
        "All database models initialized successfully!"
    );

    // Start the Express server
    app.listen(PORT, () => {
        console.log(
            `VidTube server running on port ${PORT}`
        );
    });
};

startServer().catch((error) => {
    console.error("Server startup failed:", error.message);
    process.exit(1);
});
