const express = require("express");
const dotenv = require("dotenv");
const cors = require("cors");
const helmet = require("helmet");
const mongoose = require("mongoose");

const connectDB = require("./config/db");

const authRoutes = require("./routes/authRoutes");
const videoRoutes = require("./routes/videoRoutes");
const adminVideoRoutes = require("./routes/adminVideoRoutes");
const userRoutes = require("./routes/userRoutes");
const playlistRoutes = require("./routes/playlistRoutes");

const validateEnv = require("./config/validateEnv");
const Video = require("./models/Video");
const Like = require("./models/Like");
const Favorite = require("./models/Favorite");
const WatchLater = require("./models/WatchLater");
const WatchHistory = require("./models/WatchHistory");
const Playlist = require("./models/Playlist");

// Importing startup for isolated tests must not load the application environment.
if (require.main === module) dotenv.config();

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

// Auth handles its own JSON errors and cache policy, including rejected requests.
app.use("/api/auth", authRoutes);
app.use("/api/admin/videos", adminVideoRoutes);
app.use(express.json());

// Video management routes
app.use(["/api/videos", "/api/users"], (error, req, res, next) => {
    if (![400, 413, 415].includes(error.status)) return next(error);
    res.set("Cache-Control", "private, no-store");
    return res.status(error.status).json({ success: false, message: "Invalid request body" });
});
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

// Keep unmatched API requests and errors outside controllers in the JSON contract.
app.use("/api", (req, res) => {
    res.set("Cache-Control", "private, no-store");
    return res.status(404).json({ success: false, message: "API route not found" });
});

app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    res.set("Cache-Control", "private, no-store");
    if (error instanceof URIError && error.status === 400) {
        return res.status(400).json({ success: false, message: "Invalid request" });
    }
    console.error("Unhandled request error");
    return res.status(500).json({ success: false, message: "Internal server error" });
});

// Connect database and start server
const startServer = async (host) => {
    // Validate environment variables
    validateEnv();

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

    // Resolve only after binding succeeds. Propagate bind errors to startup.
    return new Promise((resolve, reject) => {
        const server = app.listen(Number(process.env.PORT || 5000), host);
        server.once("error", reject);
        server.once("listening", () => {
            server.off("error", reject);
            console.log(`VidTube server running on port ${server.address().port}`);
            resolve(server);
        });
    });
};

if (require.main === module) {
    startServer().catch(async () => {
        console.error("Server startup failed. Check configuration, database and port.");
        process.exitCode = 1;
        await mongoose.disconnect().catch(() => console.error("Database shutdown failed"));
    });
}

module.exports = { app, startServer };
