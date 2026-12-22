const mongoose = require("mongoose");
const Video = require("../models/Video");
const escapeRegex = require("../utils/escapeRegex");

// Create a new video
const createVideo = async (req, res) => {
    try {
        const {
            title,
            description,
            category,
            creator,
            duration,
            thumbnail,
            videoUrl,
            uploaded,
            featured,
            trending,
            isPublished,
        } = req.body || {};

        // Validate required fields
        const requiredFields = {
            title,
            description,
            category,
            creator,
            duration,
            thumbnail,
            videoUrl,
        };

        for (const [field, value] of Object.entries(
            requiredFields
        )) {
            if (
                typeof value !== "string" ||
                !value.trim()
            ) {
                return res.status(400).json({
                    success: false,
                    message: `${field} is required`,
                });
            }
        }

        // Validate optional boolean fields
        const booleanFields = {
            featured,
            trending,
            isPublished,
        };

        for (const [field, value] of Object.entries(
            booleanFields
        )) {
            if (
                value !== undefined &&
                typeof value !== "boolean"
            ) {
                return res.status(400).json({
                    success: false,
                    message: `${field} must be a boolean`,
                });
            }
        }

        // Validate optional upload date
        if (
            uploaded !== undefined &&
            uploaded !== null &&
            (
                typeof uploaded !== "string" ||
                Number.isNaN(Date.parse(uploaded))
            )
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid upload date",
            });
        }

        // Create video document
        const video = await Video.create({
            title,
            description,
            category,
            creator,
            duration,
            thumbnail,
            videoUrl,
            uploaded,
            featured,
            trending,
            isPublished,

            // Server-controlled fields
            addedBy: req.user._id,
            views: 0,
            likes: 0,
        });

        return res.status(201).json({
            success: true,
            message: "Video created successfully",
            video,
        });

    } catch (error) {
        // Handle Mongoose validation errors
        if (error.name === "ValidationError") {
            return res.status(400).json({
                success: false,
                message: Object.values(error.errors)
                    .map((err) => err.message)
                    .join(", "),
            });
        }

        // Handle duplicate key errors
        if (error.code === 11000) {
            return res.status(409).json({
                success: false,
                message: "Video record already exists",
            });
        }

        console.error("Create Video Error:", error.name);

        return res.status(500).json({
            success: false,
            message: "Internal server error",
        });
    }
};

// Get all published videos with search
const getAllVideos = async (req, res) => {
    try {
        const { search } = req.query;

        // Only return published videos
        const query = {
            isPublished: true,
        };

        // Validate search parameter
        if (search !== undefined) {
            if (typeof search !== "string") {
                return res.status(400).json({
                    success: false,
                    message: "Search must be a string",
                });
            }

            const searchTerm = search.trim();

            // Limit search length
            if (searchTerm.length > 100) {
                return res.status(400).json({
                    success: false,
                    message: "Search cannot exceed 100 characters",
                });
            }

            // Apply search when provided
            if (searchTerm) {
                const searchPattern = escapeRegex(searchTerm);

                query.$or = [
                    {
                        title: {
                            $regex: searchPattern,
                            $options: "i",
                        },
                    },
                    {
                        description: {
                            $regex: searchPattern,
                            $options: "i",
                        },
                    },
                    {
                        creator: {
                            $regex: searchPattern,
                            $options: "i",
                        },
                    },
                ];
            }
        }

        // Retrieve matching videos
        const videos = await Video.find(query)
            .select("-__v -addedBy")
            .sort({ createdAt: -1, _id: -1 })
            .lean();

        return res.status(200).json({
            success: true,
            count: videos.length,
            videos,
        });

    } catch (error) {
        console.error(
            "Get All Videos Error:",
            error.name
        );

        return res.status(500).json({
            success: false,
            message: "Internal server error",
        });
    }
};

// Get a published video by ID
const getVideoById = async (req, res) => {
    try {
        // Extract video ID from URL
        const { id } = req.params;

        // Validate MongoDB ObjectId
        if (!mongoose.isObjectIdOrHexString(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid video ID",
            });
        }

        // Find published video
        const video = await Video.findOne({
            _id: id,
            isPublished: true,
        })
            .select("-__v -addedBy")
            .lean();

        // Check whether video exists
        if (!video) {
            return res.status(404).json({
                success: false,
                message: "Video not found",
            });
        }

        // Return video information
        return res.status(200).json({
            success: true,
            video,
        });

    } catch (error) {
        console.error(
            "Get Video By ID Error:",
            error.name
        );

        return res.status(500).json({
            success: false,
            message: "Internal server error",
        });
    }
};

// Update video - Administrator only
const updateVideo = async (req, res) => {
    try {
        const { id } = req.params;

        // Validate MongoDB ObjectId
        if (!mongoose.isObjectIdOrHexString(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid video ID",
            });
        }

        const body = req.body;

        // Validate request body
        if (
            !body ||
            typeof body !== "object" ||
            Array.isArray(body)
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid request body",
            });
        }

        // Allowed string fields
        const stringFields = [
            "title",
            "description",
            "category",
            "creator",
            "duration",
            "thumbnail",
            "videoUrl",
        ];

        // Allowed boolean fields
        const booleanFields = [
            "featured",
            "trending",
            "isPublished",
        ];

        // Store validated updates
        const updates = {};

        // Validate string fields
        for (const field of stringFields) {
            if (body[field] !== undefined) {
                if (
                    typeof body[field] !== "string" ||
                    !body[field].trim()
                ) {
                    return res.status(400).json({
                        success: false,
                        message: `${field} must be a non-empty string`,
                    });
                }

                updates[field] = body[field].trim();
            }
        }

        // Validate boolean fields
        for (const field of booleanFields) {
            if (body[field] !== undefined) {
                if (typeof body[field] !== "boolean") {
                    return res.status(400).json({
                        success: false,
                        message: `${field} must be a boolean`,
                    });
                }

                updates[field] = body[field];
            }
        }

        // Validate optional upload date
        if (body.uploaded !== undefined) {
            if (
                body.uploaded !== null &&
                (
                    typeof body.uploaded !== "string" ||
                    Number.isNaN(Date.parse(body.uploaded))
                )
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid upload date",
                });
            }

            updates.uploaded = body.uploaded;
        }

        // Reject empty updates
        if (Object.keys(updates).length === 0) {
            return res.status(400).json({
                success: false,
                message: "No valid fields provided for update",
            });
        }

        // Find and update the video
        const video = await Video.findByIdAndUpdate(
            id,
            { $set: updates },
            {
                returnDocument: "after",
                runValidators: true,
            }
        ).select("-__v");

        // Check whether video exists
        if (!video) {
            return res.status(404).json({
                success: false,
                message: "Video not found",
            });
        }

        return res.status(200).json({
            success: true,
            message: "Video updated successfully",
            video,
        });

    } catch (error) {
        // Handle Mongoose validation errors
        if (error.name === "ValidationError") {
            return res.status(400).json({
                success: false,
                message: Object.values(error.errors)
                    .map((err) => err.message)
                    .join(", "),
            });
        }

        if (error.name === "CastError") {
            return res.status(400).json({
                success: false,
                message: "Invalid field value",
            });
        }

        if (error.code === 11000) {
            return res.status(409).json({
                success: false,
                message: "Video record already exists",
            });
        }

        console.error("Update Video Error:", error.name);

        return res.status(500).json({
            success: false,
            message: "Internal server error",
        });
    }
};

// Delete video - Administrator only
const deleteVideo = async (req, res) => {
    try {
        const { id } = req.params;

        // Validate MongoDB ObjectId
        if (!mongoose.isObjectIdOrHexString(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid video ID",
            });
        }

        // Find and delete video
        const video = await Video.findByIdAndDelete(id);

        // Check whether video exists
        if (!video) {
            return res.status(404).json({
                success: false,
                message: "Video not found",
            });
        }

        // Return success response
        return res.status(200).json({
            success: true,
            message: "Video deleted successfully",
            video: {
                _id: video._id,
                title: video.title,
            },
        });

    } catch (error) {
        console.error(
            "Delete Video Error:",
            error.name
        );

        return res.status(500).json({
            success: false,
            message: "Internal server error",
        });
    }
};

// Increment video view count - Public
const incrementVideoView = async (req, res) => {
    try {
        const { id } = req.params;

        // Validate MongoDB ObjectId
        if (!mongoose.isObjectIdOrHexString(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid video ID",
            });
        }

        // Increment views atomically
        const video = await Video.findOneAndUpdate(
            {
                _id: id,
                isPublished: true,
            },
            {
                $inc: { views: 1 },
            },
            {
                returnDocument: "after",
                timestamps: false,
            }
        ).select("_id title views");

        // Check whether video exists
        if (!video) {
            return res.status(404).json({
                success: false,
                message: "Video not found",
            });
        }

        return res.status(200).json({
            success: true,
            message: "Video view recorded successfully",
            video,
        });

    } catch (error) {
        console.error(
            "Increment Video View Error:",
            error.name
        );

        return res.status(500).json({
            success: false,
            message: "Internal server error",
        });
    }
};

module.exports = {
    createVideo,
    getAllVideos,
    getVideoById,
    updateVideo,
    deleteVideo,
    incrementVideoView,
};