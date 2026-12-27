const mongoose = require("mongoose");
const WatchLater = require("../models/WatchLater");
const Video = require("../models/Video");

const {
    getPagination,
} = require("../utils/pagination");

// Add video to Watch Later
const addToWatchLater = async (req, res) => {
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

        // Check whether published video exists
        const video = await Video.exists({
            _id: id,
            isPublished: true,
        });

        if (!video) {
            return res.status(404).json({
                success: false,
                message: "Video not found",
            });
        }

        // Check existing Watch Later record
        const existingRecord = await WatchLater.findOne({
            user: userId,
            video: id,
        });

        if (existingRecord) {
            return res.status(200).json({
                success: true,
                message: "Video already in Watch Later",
                isWatchLater: true,
            });
        }

        // Create Watch Later record
        await WatchLater.create({
            user: userId,
            video: id,
        });

        return res.status(201).json({
            success: true,
            message: "Video added to Watch Later",
            isWatchLater: true,
        });

    } catch (error) {
        // Handle concurrent duplicate requests
        if (error.code === 11000) {
            return res.status(200).json({
                success: true,
                message: "Video already in Watch Later",
                isWatchLater: true,
            });
        }

        console.error(
            "Add To Watch Later Error:",
            error.name
        );

        return res.status(500).json({
            success: false,
            message: "Internal server error",
        });
    }
};

// Remove video from Watch Later
const removeFromWatchLater = async (req, res) => {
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

        // Remove only the current user's record
        const deletedRecord =
            await WatchLater.findOneAndDelete({
                user: userId,
                video: id,
            });

        // Handle repeated removal requests
        if (!deletedRecord) {
            return res.status(200).json({
                success: true,
                message: "Video is not in Watch Later",
                isWatchLater: false,
            });
        }

        return res.status(200).json({
            success: true,
            message: "Video removed from Watch Later",
            isWatchLater: false,
        });

    } catch (error) {
        console.error(
            "Remove From Watch Later Error:",
            error.name
        );

        return res.status(500).json({
            success: false,
            message: "Internal server error",
        });
    }
};

// Get authenticated user's Watch Later videos
const getMyWatchLater = async (req, res) => {
    try {
        const userId = req.user._id;
        const { page, limit } = req.query;

        // Validate pagination
        const pagination = getPagination(page, limit);

        if (pagination.error) {
            return res.status(400).json({
                success: false,
                message: pagination.error,
            });
        }

        const {
            page: currentPage,
            limit: pageLimit,
            skip,
        } = pagination;

        const [result] = await WatchLater.aggregate([
            // Only authenticated user's records
            {
                $match: {
                    user: userId,
                },
            },

            // Most recently saved first
            {
                $sort: {
                    createdAt: -1,
                    _id: -1,
                },
            },

            // Join with videos collection
            {
                $lookup: {
                    from: Video.collection.name,
                    localField: "video",
                    foreignField: "_id",
                    as: "video",
                },
            },

            // Exclude missing or deleted videos
            {
                $unwind: "$video",
            },

            // Only include published videos
            {
                $match: {
                    "video.isPublished": true,
                },
            },

            // Count and paginate eligible records
            {
                $facet: {
                    metadata: [
                        {
                            $count: "totalVideos",
                        },
                    ],

                    videos: [
                        { $skip: skip },
                        { $limit: pageLimit },

                        {
                            $project: {
                                _id: 0,
                                savedAt: "$createdAt",
                                video: 1,
                            },
                        },

                        {
                            $project: {
                                "video.__v": 0,
                                "video.addedBy": 0,
                            },
                        },
                    ],
                },
            },
        ]);

        const totalVideos =
            result?.metadata[0]?.totalVideos || 0;

        const videos = result?.videos || [];

        const totalPages = Math.ceil(
            totalVideos / pageLimit
        );

        return res.status(200).json({
            success: true,
            count: videos.length,

            pagination: {
                currentPage,
                limit: pageLimit,
                totalVideos,
                totalPages,
                hasNextPage: currentPage < totalPages,
                hasPrevPage:
                    totalPages > 0 && currentPage > 1,
            },

            videos,
        });

    } catch (error) {
        console.error(
            "Get My Watch Later Error:",
            error.name
        );

        return res.status(500).json({
            success: false,
            message: "Internal server error",
        });
    }
};

module.exports = {
    addToWatchLater,
    removeFromWatchLater,
    getMyWatchLater,
};