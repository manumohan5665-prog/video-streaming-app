const mongoose = require("mongoose");

const favoriteSchema = new mongoose.Schema(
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

// Prevent duplicate favorites
favoriteSchema.index(
    { user: 1, video: 1 },
    { unique: true }
);

// Retrieve recently added favorites
favoriteSchema.index({
    user: 1,
    createdAt: -1,
});

// Find favorites associated with a video
favoriteSchema.index({ video: 1 });

module.exports = mongoose.model(
    "Favorite",
    favoriteSchema
);