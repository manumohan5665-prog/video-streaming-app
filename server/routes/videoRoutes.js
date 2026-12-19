const express = require("express");

const {
    createVideo,
} = require("../controllers/videoController");

const protect = require("../middleware/authMiddleware");

const authorizeRoles = require(
    "../middleware/roleMiddleware"
);

const router = express.Router();

// Create video - Administrator only
router.post(
    "/",
    protect,
    authorizeRoles("admin"),
    createVideo
);

module.exports = router;