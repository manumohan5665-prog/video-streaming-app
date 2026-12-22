
const express = require("express");

const {
    createVideo,
    getAllVideos,
    getVideoById,
    updateVideo,
    deleteVideo,
    incrementVideoView,
} = require("../controllers/videoController");

const protect = require(
    "../middleware/authMiddleware"
);

const authorizeRoles = require(
    "../middleware/roleMiddleware"
);

const {
    videoViewLimiter,
} = require("../middleware/rateLimiter");

const router = express.Router();

// Get all published videos - Public
router.get("/", getAllVideos);

// Get published video by ID - Public
router.get("/:id", getVideoById);

// Record video view - Public
router.post(
    "/:id/view",
    videoViewLimiter,
    incrementVideoView
);

// Create video - Administrator only
router.post(
    "/",
    protect,
    authorizeRoles("admin"),
    createVideo
);

// Update video - Administrator only
router.put(
    "/:id",
    protect,
    authorizeRoles("admin"),
    updateVideo
);

// Delete video - Administrator only
router.delete(
    "/:id",
    protect,
    authorizeRoles("admin"),
    deleteVideo
);

module.exports = router;
