const mongoose = require("mongoose");
const WatchHistory = require("../models/WatchHistory");
const Video = require("../models/Video");

const {
    getPagination,
} = require("../utils/pagination");

// Record a video watch
const recordWatchHistory = async (req, res) => {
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

        // Verify published video exists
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

        const filter = {
            user: userId,
            video: id,
        };

        const update = {
            $inc: {
                watchCount: 1,
            },
            $max: {
                lastWatchedAt: new Date(),
            },
        };

        let history;

        try {
            history = await WatchHistory.findOneAndUpdate(
                filter,
                update,
                {
                    upsert: true,
                    returnDocument: "after",
                    setDefaultsOnInsert: false,
                }
            );
        } catch (error) {
            // Retry concurrent duplicate insertions
            if (error.code !== 11000) {
                throw error;
            }

            history = await WatchHistory.findOneAndUpdate(
                filter,
                update,
                {
                    returnDocument: "after",
                }
            );
        }

        if (!history) {
            return res.status(409).json({
                success: false,
                message: "History changed. Please try again.",
            });
        }

        return res.status(200).json({
            success: true,
            message: "Watch history recorded successfully",
            history: {
                video: history.video,
                watchCount: history.watchCount,
                lastWatchedAt: history.lastWatchedAt,
            },
        });

    } catch (error) {
        console.error(
            "Record Watch History Error:",
            error.name
        );

        return res.status(500).json({
            success: false,
            message: "Internal server error",
        });
    }
};

// Get authenticated user's watch history
const getMyWatchHistory = async (req, res) => {
    try {
        const userId = req.user._id;
        const { page, limit } = req.query;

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

        const [result] = await WatchHistory.aggregate([
            // Only current user's history
            {
                $match: {
                    user: userId,
                },
            },

            // Recently watched videos first
            {
                $sort: {
                    lastWatchedAt: -1,
                    _id: -1,
                },
            },

            // Join video details
            {
                $lookup: {
                    from: Video.collection.name,
                    localField: "video",
                    foreignField: "_id",
                    as: "video",
                },
            },

            // Exclude deleted videos
            {
                $unwind: "$video",
            },

            // Exclude unpublished videos
            {
                $match: {
                    "video.isPublished": true,
                },
            },

            // Count and paginate results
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
                                watchCount: 1,
                                lastWatchedAt: 1,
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
            "Get My Watch History Error:",
            error.name
        );

        return res.status(500).json({
            success: false,
            message: "Internal server error",
        });
    }
};

// Remove an individual watch history record
const removeWatchHistory = async (req, res) => {
    try {
        const { videoId } = req.params;
        const userId = req.user._id;

        if (!mongoose.isObjectIdOrHexString(videoId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid video ID",
            });
        }

        const deletedHistory =
            await WatchHistory.findOneAndDelete({
                user: userId,
                video: videoId,
            });

        if (!deletedHistory) {
            return res.status(200).json({
                success: true,
                message: "Video is not in watch history",
                removed: false,
            });
        }

        return res.status(200).json({
            success: true,
            message: "Video removed from watch history",
            removed: true,
        });

    } catch (error) {
        console.error(
            "Remove Watch History Error:",
            error.name
        );

        return res.status(500).json({
            success: false,
            message: "Internal server error",
        });
    }
};

// Clear authenticated user's entire watch history
const clearWatchHistory = async (req, res) => {
    try {
        const userId = req.user._id;

        const result = await WatchHistory.deleteMany({
            user: userId,
        });

        return res.status(200).json({
            success: true,
            message: "Watch history cleared successfully",
            deletedCount: result.deletedCount,
        });

    } catch (error) {
        console.error(
            "Clear Watch History Error:",
            error.name
        );

        return res.status(500).json({
            success: false,
            message: "Internal server error",
        });
    }
};

module.exports = {
    recordWatchHistory,
    getMyWatchHistory,
    removeWatchHistory,
    clearWatchHistory,
};