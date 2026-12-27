const mongoose = require("mongoose");
const Like = require("../models/Like");
const Video = require("../models/Video");

const {
    getPagination,
} = require("../utils/pagination");

// Like Video Controller
const likeVideo = async (req, res) => {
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

        const session = await mongoose.startSession();

        let result;

        try {
            await session.withTransaction(async () => {
                // Find published video
                const video = await Video.findOne({
                    _id: id,
                    isPublished: true,
                }).session(session);

                if (!video) {
                    result = {
                        status: 404,
                        body: {
                            success: false,
                            message: "Video not found",
                        },
                    };

                    return;
                }

                // Check whether user already liked video
                const existingLike = await Like.findOne({
                    user: userId,
                    video: id,
                }).session(session);

                if (existingLike) {
                    result = {
                        status: 200,
                        body: {
                            success: true,
                            message: "Video already liked",
                            liked: true,
                            likes: video.likes,
                        },
                    };

                    return;
                }

                // Create Like record
                await Like.create(
                    [
                        {
                            user: userId,
                            video: id,
                        },
                    ],
                    { session }
                );

                // Increment total video likes
                const updatedVideo =
                    await Video.findOneAndUpdate(
                        {
                            _id: id,
                            isPublished: true,
                        },
                        {
                            $inc: { likes: 1 },
                        },
                        {
                            returnDocument: "after",
                            session,
                            timestamps: false,
                        }
                    );

                if (!updatedVideo) {
                    throw new Error("Video update failed");
                }

                result = {
                    status: 201,
                    body: {
                        success: true,
                        message: "Video liked successfully",
                        liked: true,
                        likes: updatedVideo.likes,
                    },
                };
            });
        } finally {
            await session.endSession();
        }

        return res.status(result.status).json(result.body);

    } catch (error) {
        if (error.code === 11000) {
            return res.status(409).json({
                success: false,
                message: "Concurrent like detected. Please retry",
            });
        }

        console.error("Like Video Error:", error.name);

        return res.status(500).json({
            success: false,
            message: "Internal server error",
        });
    }
};

// Unlike Video Controller
const unlikeVideo = async (req, res) => {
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

        const session = await mongoose.startSession();

        let result;

        try {
            await session.withTransaction(async () => {
                // Find published video
                const video = await Video.findOne({
                    _id: id,
                    isPublished: true,
                }).session(session);

                if (!video) {
                    result = {
                        status: 404,
                        body: {
                            success: false,
                            message: "Video not found",
                        },
                    };

                    return;
                }

                // Remove only the authenticated user's like
                const deletedLike =
                    await Like.findOneAndDelete(
                        {
                            user: userId,
                            video: id,
                        },
                        { session }
                    );

                // Handle repeated unlike requests
                if (!deletedLike) {
                    result = {
                        status: 200,
                        body: {
                            success: true,
                            message: "Video is not liked",
                            liked: false,
                            likes: video.likes,
                        },
                    };

                    return;
                }

                // Decrement likes without allowing
                // the counter to become negative
                const updatedVideo =
                    await Video.findOneAndUpdate(
                        {
                            _id: id,
                            isPublished: true,
                            likes: { $gt: 0 },
                        },
                        {
                            $inc: { likes: -1 },
                        },
                        {
                            returnDocument: "after",
                            session,
                            timestamps: false,
                        }
                    );

                if (!updatedVideo) {
                    throw new Error(
                        "Like counter is inconsistent"
                    );
                }

                result = {
                    status: 200,
                    body: {
                        success: true,
                        message: "Video unliked successfully",
                        liked: false,
                        likes: updatedVideo.likes,
                    },
                };
            });
        } finally {
            await session.endSession();
        }

        return res.status(result.status).json(result.body);

    } catch (error) {
        console.error("Unlike Video Error:", error.name);

        return res.status(500).json({
            success: false,
            message: "Internal server error",
        });
    }
};

// Get My Liked Videos Controller
const getMyLikedVideos = async (req, res) => {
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

        const [result] = await Like.aggregate([
            // Retrieve only the current user's likes
            {
                $match: {
                    user: userId,
                },
            },

            // Most recently liked first
            {
                $sort: {
                    createdAt: -1,
                    _id: -1,
                },
            },

            // Join video information
            {
                $lookup: {
                    from: Video.collection.name,
                    localField: "video",
                    foreignField: "_id",
                    as: "video",
                },
            },

            // Remove missing/deleted videos
            {
                $unwind: "$video",
            },

            // Only include published videos
            {
                $match: {
                    "video.isPublished": true,
                },
            },

            // Count and paginate matching records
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
                                likedAt: "$createdAt",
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
            "Get My Liked Videos Error:",
            error.name
        );

        return res.status(500).json({
            success: false,
            message: "Internal server error",
        });
    }
};

module.exports = {
    likeVideo,
    unlikeVideo,
    getMyLikedVideos,
};