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

const { privateResponse, emptyPayload } = require("../middleware/privateInteraction");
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
    privateResponse,
    protect,
    interactionLimiter,
    emptyPayload,
    likeVideo
);

router.delete(
    "/:id/like",
    privateResponse,
    protect,
    interactionLimiter,
    emptyPayload,
    unlikeVideo
);

// FAVORITES ROUTES

router.post(
    "/:id/favorite",
    privateResponse,
    protect,
    interactionLimiter,
    emptyPayload,
    addToFavorites
);

router.delete(
    "/:id/favorite",
    privateResponse,
    protect,
    interactionLimiter,
    emptyPayload,
    removeFromFavorites
);

// WATCH LATER ROUTES

router.post(
    "/:id/watch-later",
    privateResponse,
    protect,
    interactionLimiter,
    emptyPayload,
    addToWatchLater
);

router.delete(
    "/:id/watch-later",
    privateResponse,
    protect,
    interactionLimiter,
    emptyPayload,
    removeFromWatchLater
);

// WATCH HISTORY ROUTES

router.post(
    "/:id/history",
    privateResponse,
    protect,
    interactionLimiter,
    emptyPayload,
    recordWatchHistory
);

// INTERACTION STATUS ROUTE

router.get(
    "/:id/interactions",
    privateResponse,
    protect,
    interactionReadLimiter,
    getVideoInteractions
);

// =========================
// ADMIN ROUTES
// =========================

const adminWrite = [
    (req, res, next) => {
        res.set("Cache-Control", "private, no-store");
        next();
    },
    protect,
    authorizeRoles("admin"),
];

router.post(
    "/",
    adminWrite,
    createVideo
);

router.put(
    "/:id",
    adminWrite,
    updateVideo
);

router.delete(
    "/:id",
    adminWrite,
    deleteVideo
);

module.exports = router;
