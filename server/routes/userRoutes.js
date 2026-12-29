const express = require("express");

const {
    getMyLikedVideos,
} = require("../controllers/likeController");

const {
    getMyFavorites,
} = require("../controllers/favoriteController");

const {
    getMyWatchLater,
} = require("../controllers/watchLaterController");

const {
    getMyWatchHistory,
    removeWatchHistory,
    clearWatchHistory,
} = require("../controllers/watchHistoryController");

const protect = require("../middleware/authMiddleware");

const {
    interactionLimiter,
    interactionReadLimiter,
} = require("../middleware/rateLimiter");

const { privateResponse, emptyPayload } = require("../middleware/privateInteraction");
const router = express.Router();

// Protect all personal user responses from caching
router.use(privateResponse);

// Personal liked videos
router.get(
    "/me/likes",
    protect,
    interactionReadLimiter,
    getMyLikedVideos
);

// Personal favorite videos
router.get(
    "/me/favorites",
    protect,
    interactionReadLimiter,
    getMyFavorites
);

// Personal Watch Later videos
router.get(
    "/me/watch-later",
    protect,
    interactionReadLimiter,
    getMyWatchLater
);

// Personal watch history
router.get(
    "/me/history",
    protect,
    interactionReadLimiter,
    getMyWatchHistory
);

// Remove individual history
router.delete(
    "/me/history/:videoId",
    protect,
    interactionLimiter,
    emptyPayload,
    removeWatchHistory
);

// Clear personal watch history
router.delete(
    "/me/history",
    protect,
    interactionLimiter,
    emptyPayload,
    clearWatchHistory
);

module.exports = router;
