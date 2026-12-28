const express = require("express");
const {
    createPlaylist,
    getMyPlaylists,
    getPublicPlaylists,
    getPlaylistById,
    updatePlaylist,
    deletePlaylist,
    addVideoToPlaylist,
    removeVideoFromPlaylist,
} = require("../controllers/playlistController");
const protect = require("../middleware/authMiddleware");
const {
    interactionLimiter,
    interactionReadLimiter,
} = require("../middleware/rateLimiter");

const router = express.Router();

const privateResponse = (req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    next();
};

router.get(
    "/me",
    privateResponse,
    protect,
    interactionReadLimiter,
    getMyPlaylists
);

const optionalAuth = (req, res, next) => {
    if (req.headers.authorization === undefined) {
        return next();
    }

    return protect(req, res, next);
};

router.get(
    "/public",
    privateResponse,
    optionalAuth,
    interactionReadLimiter,
    getPublicPlaylists
);

router.get(
    "/:id",
    privateResponse,
    optionalAuth,
    interactionReadLimiter,
    getPlaylistById
);

const playlistWrite = [
    privateResponse,
    protect,
    interactionLimiter,
    (req, res, next) => {
        if (req.is("application/json") === false) {
            return res.status(415).json({
                success: false,
                message: "Content-Type must be application/json",
            });
        }

        next();
    },
    express.json({ limit: "100kb" }),
    (error, req, res, next) => {
        const messages = {
            400: "Invalid JSON request body",
            413: "Request body exceeds 100 KB",
            415: "Unsupported request encoding or charset",
        };

        if (!Object.hasOwn(messages, error.status)) {
            return next(error);
        }

        return res.status(error.status).json({
            success: false,
            message: messages[error.status],
        });
    },
];

router.post("/", playlistWrite, createPlaylist);
router.patch("/:id", playlistWrite, updatePlaylist);
const bodylessWrite = [privateResponse, protect, interactionLimiter];
router.delete("/:id", bodylessWrite, deletePlaylist);
router.post("/:id/videos/:videoId", bodylessWrite, addVideoToPlaylist);
router.delete("/:id/videos/:videoId", bodylessWrite, removeVideoFromPlaylist);

module.exports = router;
