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

const {
    likeVideo,
    unlikeVideo,
} = require("../controllers/likeController");

const {
    addToFavorites,
    removeFromFavorites,
} = require("../controllers/favoriteController");

const {
    addToWatchLater,
    removeFromWatchLater,
} = require("../controllers/watchLaterController");

const {
    recordWatchHistory,
} = require("../controllers/watchHistoryController");

const {
    getVideoInteractions,
} = require("../controllers/interactionController");

const protect = require("../middleware/authMiddleware");

const authorizeRoles = require("../middleware/roleMiddleware");

const {
    videoViewLimiter,
    interactionLimiter,
    interactionReadLimiter,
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

// LIKE ROUTES

router.post(
    "/:id/like",
    protect,
    interactionLimiter,
    likeVideo
);

router.delete(
    "/:id/like",
    protect,
    interactionLimiter,
    unlikeVideo
);

// FAVORITES ROUTES

router.post(
    "/:id/favorite",
    protect,
    interactionLimiter,
    addToFavorites
);

router.delete(
    "/:id/favorite",
    protect,
    interactionLimiter,
    removeFromFavorites
);

// WATCH LATER ROUTES

router.post(
    "/:id/watch-later",
    protect,
    interactionLimiter,
    addToWatchLater
);

router.delete(
    "/:id/watch-later",
    protect,
    interactionLimiter,
    removeFromWatchLater
);

// WATCH HISTORY ROUTES

router.post(
    "/:id/history",
    protect,
    interactionLimiter,
    recordWatchHistory
);

// INTERACTION STATUS ROUTE

router.get(
    "/:id/interactions",
    protect,
    interactionReadLimiter,
    getVideoInteractions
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