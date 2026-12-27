const mongoose = require("mongoose");

const likeSchema = new mongoose.Schema(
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

// Prevent duplicate likes
likeSchema.index(
    { user: 1, video: 1 },
    { unique: true }
);

// Retrieve user's liked videos efficiently
likeSchema.index({
    user: 1,
    createdAt: -1,
});

// Retrieve likes associated with a video
likeSchema.index({ video: 1 });

module.exports = mongoose.model(
    "Like",
    likeSchema
);