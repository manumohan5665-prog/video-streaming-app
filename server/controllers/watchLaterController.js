const { publishedJoin, joinedVideoFields } = require("../utils/publicVideo");
const mongoose = require("mongoose");
const WatchLater = require("../models/WatchLater");
const { withPublishedVideo } = require("../utils/videoTransaction");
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

        const created = await withPublishedVideo(id, async session => {
            const filter = { user: userId, video: id };
            if (await WatchLater.exists(filter).session(session)) return false;
            await WatchLater.create([filter], { session });
            return true;
        });

        if (created === undefined) {
            return res.status(404).json({
                success: false,
                message: "Video not found",
            });
        }

        if (!created) {
            return res.status(200).json({
                success: true,
                message: "Video already in Watch Later",
                isWatchLater: true,
            });
        }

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
                $match: publishedJoin,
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
                                ...joinedVideoFields,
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
