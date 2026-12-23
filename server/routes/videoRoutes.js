const express = require("express");

const {
    createVideo,
    getAllVideos,
    getVideoById,
    updateVideo,
    deleteVideo,
    incrementVideoView,
    getTrendingVideos,
    getFeaturedVideos,
} = require("../controllers/videoController");

const protect = require("../middleware/authMiddleware");

const authorizeRoles = require("../middleware/roleMiddleware");

const {
    videoViewLimiter,
} = require("../middleware/rateLimiter");

const router = express.Router();

// =========================
// PUBLIC ROUTES
// =========================

router.get("/", getAllVideos);

router.get("/trending", getTrendingVideos);

router.get("/featured", getFeaturedVideos);

router.get("/:id", getVideoById);

router.post(
    "/:id/view",
    videoViewLimiter,
    incrementVideoView
);

// =========================
// ADMIN ROUTES
// =========================

router.post(
    "/",
    protect,
    authorizeRoles("admin"),
    createVideo
);

router.put(
    "/:id",
    protect,
    authorizeRoles("admin"),
    updateVideo
);

router.delete(
    "/:id",
    protect,
    authorizeRoles("admin"),
    deleteVideo
);

module.exports = router;