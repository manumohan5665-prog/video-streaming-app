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

module.exports = {
    createVideo,
};