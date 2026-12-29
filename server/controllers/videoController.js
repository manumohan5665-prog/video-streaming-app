const mongoose = require("mongoose");
const Video = require("../models/Video");
const Playlist = require("../models/Playlist");
const Like = require("../models/Like");
const Favorite = require("../models/Favorite");
const WatchLater = require("../models/WatchLater");
const WatchHistory = require("../models/WatchHistory");
const escapeRegex = require("../utils/escapeRegex");

const {
    VIDEO_CATEGORIES,
    normalizeCategory,
} = require("../utils/videoCategories");
const {
    VIDEO_SORT_OPTIONS,
    getVideoSort,
} = require("../utils/videoSortOptions");
const { getPagination } = require("../utils/pagination");
const { publishedOnly, publicVideoFields } = require("../utils/publicVideo");

const stringFields = ["title", "description", "category", "creator", "duration", "thumbnail", "videoUrl"];
const booleanFields = ["featured", "trending", "isPublished"];
const writableFields = new Set([...stringFields, ...booleanFields, "uploaded"]);
const hasUnknownFields = body => Object.keys(body).some(key => !writableFields.has(key));

// Create a new video
const createVideo = async (req, res) => {
    try {
        if (hasUnknownFields(req.body ?? {})) {
            return res.status(400).json({ success: false, message: "Unsupported video field" });
        }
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
        const flags = {
            featured,
            trending,
            isPublished,
        };

        for (const [field, value] of Object.entries(
            flags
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

// Get published videos with search, filtering,
// sorting and pagination
const getAllVideos = async (req, res) => {
    try {
        const {
            search,
            category,
            sort,
            page,
            limit,
        } = req.query;

        const query = {
            ...publishedOnly,
        };

        // =========================
        // SEARCH FUNCTIONALITY
        // =========================

        if (search !== undefined) {
            if (typeof search !== "string") {
                return res.status(400).json({
                    success: false,
                    message: "Search must be a string",
                });
            }

            const searchTerm = search.trim();

            if (searchTerm.length > 100) {
                return res.status(400).json({
                    success: false,
                    message: "Search cannot exceed 100 characters",
                });
            }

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

        // =========================
        // CATEGORY FILTERING
        // =========================

        if (category !== undefined) {
            if (typeof category !== "string") {
                return res.status(400).json({
                    success: false,
                    message: "Category must be a string",
                });
            }

            const categoryTerm = category.trim();

            if (
                categoryTerm &&
                categoryTerm.toLowerCase() !== "all"
            ) {
                const normalizedCategory =
                    normalizeCategory(categoryTerm);

                if (!normalizedCategory) {
                    return res.status(400).json({
                        success: false,
                        message: "Invalid video category",
                        allowedCategories: VIDEO_CATEGORIES,
                    });
                }

                query.category = normalizedCategory;
            }
        }

        // =========================
        // VIDEO SORTING
        // =========================

        let sortOption = "latest";

        if (sort !== undefined) {
            if (typeof sort !== "string") {
                return res.status(400).json({
                    success: false,
                    message: "Sort must be a string",
                });
            }

            const sortTerm = sort.trim().toLowerCase();

            if (sortTerm) {
                if (!VIDEO_SORT_OPTIONS.includes(sortTerm)) {
                    return res.status(400).json({
                        success: false,
                        message: "Invalid sorting option",
                        allowedSortOptions: VIDEO_SORT_OPTIONS,
                    });
                }

                sortOption = sortTerm;
            }
        }

        const sortBy = getVideoSort(sortOption);

        // =========================
        // PAGINATION
        // =========================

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

        // =========================
        // DATABASE QUERIES
        // =========================

        const [totalVideos, videos] = await Promise.all([
            Video.countDocuments(query),

            Video.find(query)
                .select(publicVideoFields)
                .sort(sortBy)
                .skip(skip)
                .limit(pageLimit)
                .lean(),
        ]);

        const totalPages = Math.ceil(
            totalVideos / pageLimit
        );

        // =========================
        // SEND RESPONSE
        // =========================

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
            ...publishedOnly,
        })
            .select(publicVideoFields)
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

// Only playlists containing this video get a new version and updatedAt.
const removePlaylistReferences = (videoId, session) => Playlist.updateMany(
    { "videos.video": videoId },
    { $pull: { videos: { video: videoId } }, $inc: { __v: 1 } },
    { session }
);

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

        if (hasUnknownFields(body)) {
            return res.status(400).json({ success: false, message: "Unsupported video field" });
        }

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
        const applyUpdate = (session) => Video.findByIdAndUpdate(
            id,
            { $set: updates },
            {
                returnDocument: "after",
                runValidators: true,
                session,
            }
        ).select(publicVideoFields + " addedBy");

        const video = updates.isPublished === false
            ? await mongoose.connection.transaction(async (session) => {
                const updated = await applyUpdate(session);
                if (updated) {
                    await removePlaylistReferences(id, session);
                }
                return updated;
            })
            : await applyUpdate();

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

// Delete video and associated interaction records
const deleteVideo = async (req, res) => {
    try {
        const { id } = req.params;

        if (!mongoose.isObjectIdOrHexString(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid video ID",
            });
        }

        const result = await mongoose.connection.transaction(
            async (session) => {
                // Delete the video inside the transaction
                const video = await Video.findByIdAndDelete(
                    id,
                    { session }
                );

                if (!video) {
                    return null;
                }

                await removePlaylistReferences(id, session);

                // Delete associated likes
                const likes = await Like.deleteMany(
                    { video: id },
                    { session }
                );

                // Delete associated favorites
                const favorites = await Favorite.deleteMany(
                    { video: id },
                    { session }
                );

                // Delete associated Watch Later records
                const watchLater = await WatchLater.deleteMany(
                    { video: id },
                    { session }
                );

                // Delete associated history
                const history = await WatchHistory.deleteMany(
                    { video: id },
                    { session }
                );

                return {
                    video: {
                        _id: video._id,
                        title: video.title,
                    },

                    deletedInteractions: {
                        likes: likes.deletedCount,
                        favorites: favorites.deletedCount,
                        watchLater: watchLater.deletedCount,
                        history: history.deletedCount,
                    },
                };
            }
        );

        if (!result) {
            return res.status(404).json({
                success: false,
                message: "Video not found",
            });
        }

        return res.status(200).json({
            success: true,
            message: "Video deleted successfully",
            video: result.video,
            deletedInteractions: result.deletedInteractions,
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
                ...publishedOnly,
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

// Get published trending videos
const getTrendingVideos = async (req, res) => {
    try {
        const { page, limit } = req.query;

        // Only published trending videos
        const query = {
            ...publishedOnly,
            trending: true,
        };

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

        // Retrieve trending videos and total count
        const [totalVideos, videos] = await Promise.all([
            Video.countDocuments(query),

            Video.find(query)
                .select(publicVideoFields)
                .sort(getVideoSort("popular"))
                .skip(skip)
                .limit(pageLimit)
                .lean(),
        ]);

        // Calculate total pages
        const totalPages = Math.ceil(
            totalVideos / pageLimit
        );

        // Send response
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
            "Get Trending Videos Error:",
            error.name
        );

        return res.status(500).json({
            success: false,
            message: "Internal server error",
        });
    }
};

// Get published featured videos
const getFeaturedVideos = async (req, res) => {
    try {
        const { page, limit } = req.query;

        // Only published featured videos
        const query = {
            ...publishedOnly,
            featured: true,
        };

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

        // Retrieve featured videos and total count
        const [totalVideos, videos] = await Promise.all([
            Video.countDocuments(query),

            Video.find(query)
                .select(publicVideoFields)
                .sort(getVideoSort("latest"))
                .skip(skip)
                .limit(pageLimit)
                .lean(),
        ]);

        // Calculate total pages
        const totalPages = Math.ceil(
            totalVideos / pageLimit
        );

        // Send response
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
            "Get Featured Videos Error:",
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
    getTrendingVideos,
    getFeaturedVideos,
};
