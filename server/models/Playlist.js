const mongoose = require("mongoose");

const MAX_PLAYLIST_VIDEOS = 100;

// Individual video inside a playlist
const playlistVideoSchema = new mongoose.Schema(
    {
        video: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Video",
            required: true,
        },

        addedAt: {
            type: Date,
            default: Date.now,
            required: true,
        },
    },
    {
        _id: false,
    }
);

// Main playlist schema
const playlistSchema = new mongoose.Schema(
    {
        name: {
            type: String,
            cast: false,
            required: [true, "Playlist name is required"],
            trim: true,
            minlength: [
                2,
                "Playlist name must be at least 2 characters",
            ],
            maxlength: [
                100,
                "Playlist name cannot exceed 100 characters",
            ],
        },

        description: {
            type: String,
            cast: false,
            trim: true,
            maxlength: [
                500,
                "Description cannot exceed 500 characters",
            ],
            default: "",
        },

        user: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: [true, "Playlist owner is required"],
        },

        videos: {
            type: [playlistVideoSchema],
            required: true,
            castNonArrays: false,
            default: [],

            // Atomic additions must also filter by owner, remaining space
            // and absent video ID. Query updates bypass save version checks.
            validate: [
                {
                    validator: function (videos) {
                        return videos.length <= MAX_PLAYLIST_VIDEOS;
                    },

                    message: `Playlist cannot exceed ${MAX_PLAYLIST_VIDEOS} videos`,
                },

                {
                    validator: function (videos) {
                        return Array.from(videos).every((item) => item != null);
                    },

                    message: "Playlist entries cannot be empty",
                },

                {
                    validator: function (videos) {
                        const videoIds = videos.map(
                            (item) => String(item?.video?._id ?? item?.video)
                        );

                        return (
                            new Set(videoIds).size === videoIds.length
                        );
                    },

                    message: "Playlist cannot contain duplicate videos",
                },
            ],
        },

        visibility: {
            type: String,
            enum: ["public", "private"],
            default: "private",
            required: true,
        },
    },
    {
        timestamps: true,
        optimisticConcurrency: true,
    }
);

playlistSchema.statics.MAX_PLAYLIST_VIDEOS = MAX_PLAYLIST_VIDEOS;

// Retrieve a user's playlists
playlistSchema.index({
    user: 1,
    updatedAt: -1,
    _id: -1,
});

// Retrieve public playlists
playlistSchema.index({
    visibility: 1,
    updatedAt: -1,
    _id: -1,
});

// Find playlists containing a particular video
playlistSchema.index({
    "videos.video": 1,
});

module.exports = mongoose.model(
    "Playlist",
    playlistSchema
);
