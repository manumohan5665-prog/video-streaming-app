const mongoose = require("mongoose");

const watchLaterSchema = new mongoose.Schema(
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
    },
    {
        timestamps: true,
    }
);

// Prevent duplicate Watch Later records
watchLaterSchema.index(
    { user: 1, video: 1 },
    { unique: true }
);

// Retrieve recently saved videos
watchLaterSchema.index({
    user: 1,
    createdAt: -1,
});

// Find saved records associated with a video
watchLaterSchema.index({ video: 1 });

module.exports = mongoose.model(
    "WatchLater",
    watchLaterSchema
);