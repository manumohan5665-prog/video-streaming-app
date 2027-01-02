const mongoose = require("mongoose");

// Validate HTTPS URLs
const isHttpsUrl = (value) => {
    try {
        const url = new URL(value);

        return (
            url.protocol === "https:" &&
            !url.username &&
            !url.password
        );
    } catch {
        return false;
    }
};

// Validate YouTube embed URLs
const isYouTubeEmbedUrl = (value) => {
    try {
        const url = new URL(value);

        const allowedHosts = [
            "www.youtube.com",
            "www.youtube-nocookie.com",
        ];

        return (
            isHttpsUrl(value) &&
            allowedHosts.includes(url.hostname) &&
            !url.port &&
            /^\/embed\/[A-Za-z0-9_-]{11}$/.test(
                url.pathname
            )
        );
    } catch {
        return false;
    }
};

// Video schema
const videoSchema = new mongoose.Schema(
    {
        legacyId: {
            type: Number,
            unique: true,
            sparse: true,
            min: 1,
            validate: Number.isInteger,
        },

        title: {
            type: String,
            required: [true, "Video title is required"],
            trim: true,
            minlength: [3, "Title is too short"],
            maxlength: [150, "Title cannot exceed 150 characters"],
        },

        description: {
            type: String,
            required: [true, "Description is required"],
            trim: true,
            maxlength: [
                5000,
                "Description cannot exceed 5000 characters",
            ],
        },

        category: {
            type: String,
            required: [true, "Category is required"],
            enum: [
                "Education",
                "Music",
                "Comedy",
                "Sports",
                "Travel",
            ],
        },

        creator: {
            type: String,
            required: [true, "Creator name is required"],
            trim: true,
            maxlength: 100,
        },

        duration: {
            type: String,
            required: [true, "Video duration is required"],
            trim: true,
            match: [
                /^(?:\d+:[0-5]\d|[0-5]?\d:[0-5]\d:[0-5]\d)$/,
                "Duration must be in MM:SS or HH:MM:SS format",
            ],
        },

        thumbnail: {
            type: String,
            required: [true, "Thumbnail URL is required"],
            trim: true,
            maxlength: 2048,
            validate: {
                validator: isHttpsUrl,
                message: "Thumbnail must be a valid HTTPS URL",
            },
        },

        videoUrl: {
            type: String,
            required: [true, "Video URL is required"],
            trim: true,
            maxlength: 2048,
            validate: {
                validator: isYouTubeEmbedUrl,
                message: "A valid YouTube embed URL is required",
            },
        },

        views: {
            type: Number,
            default: 0,
            min: 0,
            validate: Number.isSafeInteger,
        },

        likes: {
            type: Number,
            default: 0,
            min: 0,
            validate: Number.isSafeInteger,
        },

        uploaded: {
            type: Date,
            default: null,
        },

        featured: {
            type: Boolean,
            default: false,
        },

        trending: {
            type: Boolean,
            default: false,
        },

        isPublished: {
            type: Boolean,
            default: false,
        },

        addedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: [true, "Video administrator is required"],
        },
    },
    {
        timestamps: true,
    }
);

// Match latest and reverse (oldest) pagination, including tied timestamps.
videoSchema.index({
    isPublished: 1,
    createdAt: -1,
    _id: -1,
});

videoSchema.index({
    isPublished: 1,
    category: 1,
    createdAt: -1,
});

videoSchema.index({
    isPublished: 1,
    views: -1,
});

// Export Video model
module.exports = mongoose.model("Video", videoSchema);
