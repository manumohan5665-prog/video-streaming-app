const mongoose = require("mongoose");
const Video = require("../models/Video");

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

// Get all published videos
const getAllVideos = async (req, res) => {
    try {
        // Retrieve only published videos
        const videos = await Video.find({
            isPublished: true,
        })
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

module.exports = {
    createVideo,
    getAllVideos,
    getVideoById,
};