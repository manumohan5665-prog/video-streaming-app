const express = require("express");

const {
    createVideo,
    getAllVideos,
    getVideoById,
} = require("../controllers/videoController");

const protect = require(
    "../middleware/authMiddleware"
);

const authorizeRoles = require(
    "../middleware/roleMiddleware"
);

const router = express.Router();

// Get all published videos - Public
router.get("/", getAllVideos);

// Get published video by ID - Public
router.get("/:id", getVideoById);

// Create video - Administrator only
router.post(
    "/",
    protect,
    authorizeRoles("admin"),
    createVideo
);

module.exports = router;