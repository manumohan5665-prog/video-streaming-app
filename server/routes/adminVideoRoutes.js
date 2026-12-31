const express = require("express");
const protect = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/roleMiddleware");
const { privateResponse, emptyPayload } = require("../middleware/privateInteraction");
const { interactionReadLimiter } = require("../middleware/rateLimiter");
const { listVideos, getVideo } = require("../controllers/adminVideoController");

const router = express.Router();
router.use(privateResponse, protect, authorizeRoles("admin"), interactionReadLimiter, emptyPayload);
router.get("/", listVideos);
router.get("/:id", getVideo);

module.exports = router;
