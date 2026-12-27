const mongoose = require("mongoose");

const watchHistorySchema = new mongoose.Schema(
    {
        user: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },

        video: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Video",
            required: true,
        },

        lastWatchedAt: {
            type: Date,
            default: Date.now,
            required: true,
        },

        watchCount: {
            type: Number,
            default: 1,
            min: 1,
            validate: Number.isSafeInteger,
        },
    },
    {
        timestamps: true,
    }
);

// One history record per user and video
watchHistorySchema.index(
    { user: 1, video: 1 },
    { unique: true }
);

// Retrieve recently watched videos
watchHistorySchema.index({
    user: 1,
    lastWatchedAt: -1,
    _id: -1,
});

// Find history records associated with a video
watchHistorySchema.index({ video: 1 });

module.exports = mongoose.model(
    "WatchHistory",
    watchHistorySchema
);