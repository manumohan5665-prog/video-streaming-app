const mongoose = require("mongoose");
const Favorite = require("../models/Favorite");
const Video = require("../models/Video");

const {
    getPagination,
} = require("../utils/pagination");


// Add video to Favorites
const addToFavorites = async (req, res) => {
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

        // Check existing favorite
        const existingFavorite = await Favorite.findOne({
            user: userId,
            video: id,
        });

        if (existingFavorite) {
            return res.status(200).json({
                success: true,
                message: "Video already in favorites",
                isFavorite: true,
            });
        }

        // Create favorite record
        await Favorite.create({
            user: userId,
            video: id,
        });

        return res.status(201).json({
            success: true,
            message: "Video added to favorites",
            isFavorite: true,
        });

    } catch (error) {
        // Handle concurrent duplicate requests
        if (error.code === 11000) {
            return res.status(200).json({
                success: true,
                message: "Video already in favorites",
                isFavorite: true,
            });
        }

        console.error(
            "Add To Favorites Error:",
            error.name
        );

        return res.status(500).json({
            success: false,
            message: "Internal server error",
        });
    }
};


// Remove video from Favorites
const removeFromFavorites = async (req, res) => {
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

        // Remove only the authenticated user's record
        const deletedFavorite =
            await Favorite.findOneAndDelete({
                user: userId,
                video: id,
            });

        // Handle repeated remove requests
        if (!deletedFavorite) {
            return res.status(200).json({
                success: true,
                message: "Video is not in favorites",
                isFavorite: false,
            });
        }

        return res.status(200).json({
            success: true,
            message: "Video removed from favorites",
            isFavorite: false,
        });

    } catch (error) {
        console.error(
            "Remove From Favorites Error:",
            error.name
        );

        return res.status(500).json({
            success: false,
            message: "Internal server error",
        });
    }
};

// Get authenticated user's favorite videos
const getMyFavorites = async (req, res) => {
    try {
        const userId = req.user._id;
        const { page, limit } = req.query;

        // Validate pagination parameters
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

        const [result] = await Favorite.aggregate([
            // Only authenticated user's favorites
            {
                $match: {
                    user: userId,
                },
            },

            // Recently added favorites first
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

            // Remove missing or deleted videos
            {
                $unwind: "$video",
            },

            // Only include published videos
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
                                favoritedAt: "$createdAt",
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
            "Get My Favorites Error:",
            error.name
        );

        return res.status(500).json({
            success: false,
            message: "Internal server error",
        });
    }
};

module.exports = {
    addToFavorites,
    removeFromFavorites,
    getMyFavorites,
};