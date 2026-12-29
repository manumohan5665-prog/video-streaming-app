const { publishedOnly } = require("../utils/publicVideo");
const mongoose = require("mongoose");

const Video = require("../models/Video");
const Like = require("../models/Like");
const Favorite = require("../models/Favorite");
const WatchLater = require("../models/WatchLater");
const WatchHistory = require("../models/WatchHistory");

// Get all interaction states for a specific video for the current user
const getVideoInteractions = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user._id;

    // Validate video ID
    if (!mongoose.isObjectIdOrHexString(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid video ID",
      });
    }

    // Verify published video exists
    const isAvailable = () => Video.exists({
      _id: id,
      ...publishedOnly,
    });

    if (!await isAvailable()) {
      return res.status(404).json({
        success: false,
        message: "Video not found",
      });
    }

    // Current user's interaction filter
    const filter = {
      user: userId,
      video: id,
    };

    // Retrieve all interaction states concurrently
    const [
      liked,
      favorite,
      watchLater,
      history,
    ] = await Promise.all([
      Like.exists(filter),

      Favorite.exists(filter),

      WatchLater.exists(filter),

      WatchHistory.findOne(filter)
        .select("watchCount lastWatchedAt -_id")
        .lean(),
    ]);

    // Deletion or unpublishing may have committed during the parallel reads.
    if (!await isAvailable()) {
      return res.status(404).json({
        success: false,
        message: "Video not found",
      });
    }

    // Prevent caching of personal interaction data
    res.set("Cache-Control", "private, no-store");

    return res.status(200).json({
      success: true,

      interactions: {
        isLiked: Boolean(liked),

        isFavorite: Boolean(favorite),

        isWatchLater: Boolean(watchLater),

        hasWatched: Boolean(history),

        watchCount: history?.watchCount ?? 0,

        lastWatchedAt:
          history?.lastWatchedAt ?? null,
      },
    });

  } catch (error) {
    console.error(
      "Get Video Interactions Error:",
      error.name
    );

    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

module.exports = {
  getVideoInteractions,
};
