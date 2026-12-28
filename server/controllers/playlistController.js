const mongoose = require("mongoose");
const Playlist = require("../models/Playlist");
const Video = require("../models/Video");
const User = require("../models/User");
const { getPagination } = require("../utils/pagination");

const allowedFields = new Set(["name", "description", "visibility"]);

// Plain equality also matches array elements in malformed legacy documents.
const ownedBy = (user) => ({
    user,
    $expr: { $eq: [{ $type: "$user" }, "objectId"] },
});
const publishedOnly = {
    isPublished: true,
    $expr: { $eq: ["$isPublished", true] },
};

// Match the public video API without exposing future internal fields.
const publicVideoFields =
    "_id legacyId title description category creator duration thumbnail videoUrl " +
    "views likes uploaded featured trending isPublished createdAt updatedAt";

const validatePlaylistFields = (body, partial = false) => {
    const invalid = (error) => ({ error });
    if (!body || typeof body !== "object" || Array.isArray(body)) {
        return invalid("Request body must be an object");
    }

    const keys = Object.keys(body);
    if (partial && keys.length === 0) {
        return invalid("At least one playlist field is required");
    }
    if (keys.some((key) => !allowedFields.has(key))) {
        return invalid("Only name, description and visibility are allowed");
    }

    const fields = {};
    if (!partial || Object.hasOwn(body, "name")) {
        if (typeof body.name !== "string") {
            return invalid("Playlist name must be a string");
        }
        fields.name = body.name.trim();
        if (fields.name.length < 2 || fields.name.length > 100) {
            return invalid("Playlist name must be between 2 and 100 characters");
        }
    }

    if (Object.hasOwn(body, "description")) {
        if (typeof body.description !== "string") {
            return invalid("Description must be a string");
        }
        fields.description = body.description.trim();
        // Preserve the original POST input limit. PATCH validates trimmed text.
        const length = partial ? fields.description.length : body.description.length;
        if (length > 500) {
            return invalid("Description must be a string of at most 500 characters");
        }
    }

    if (Object.hasOwn(body, "visibility")) {
        if (body.visibility !== "public" && body.visibility !== "private") {
            return invalid("Visibility must be public or private");
        }
        fields.visibility = body.visibility;
    }

    return { fields };
};

const createPlaylist = async (req, res) => {
    const { fields, error } = validatePlaylistFields(req.body);
    if (error) {
        return res.status(400).json({ success: false, message: error });
    }

    try {
        const playlist = await Playlist.create({
            user: req.user._id,
            name: fields.name,
            description: fields.description ?? "",
            visibility: fields.visibility ?? "private",
            videos: [],
        });

        return res.status(201).json({
            success: true,
            message: "Playlist created successfully",
            playlist: {
                _id: playlist._id,
                name: playlist.name,
                description: playlist.description,
                visibility: playlist.visibility,
                videos: playlist.videos,
            },
        });
    } catch (error) {
        if (error.name === "ValidationError") {
            return res.status(400).json({
                success: false,
                message: Object.values(error.errors).map((err) => err.message).join(", "),
            });
        }

        console.error("Create Playlist Error:", error.name);
        return res.status(500).json({
            success: false,
            message: "Internal server error",
        });
    }
};

const getPlaylistPagination = (query, defaultLimit, maxLimit) => {
    if (Object.keys(query).some((key) => key !== "page" && key !== "limit")) {
        return { error: "Only page and limit are allowed" };
    }

    const { page, limit = defaultLimit } = query;
    return getPagination(page, limit, maxLimit);
};

const playlistPage = (playlists, result, pagination) => {
    const { page: currentPage, limit } = pagination;
    const totalPlaylists = result?.metadata[0]?.totalPlaylists ?? 0;
    const totalPages = Math.ceil(totalPlaylists / limit);

    return {
        success: true,
        count: playlists.length,
        pagination: {
            currentPage,
            limit,
            totalPlaylists,
            totalPages,
            hasNextPage: currentPage < totalPages,
            hasPrevPage: totalPages > 0 && currentPage > 1,
        },
        playlists,
    };
};

const getMyPlaylists = async (req, res) => {
    try {
        const pagination = getPlaylistPagination(req.query, "10");
        if (pagination.error) {
            return res.status(400).json({
                success: false,
                message: pagination.error,
            });
        }

        const { limit: pageLimit, skip } = pagination;

        // Match and sort before the facet to use the owner and recency index.
        const [result] = await Playlist.aggregate([
            { $match: ownedBy(req.user._id) },
            { $sort: { updatedAt: -1, _id: -1 } },
            {
                $facet: {
                    metadata: [{ $count: "totalPlaylists" }],
                    playlists: [
                        { $skip: skip },
                        { $limit: pageLimit },
                        {
                            $project: {
                                _id: 1,
                                name: 1,
                                description: 1,
                                visibility: 1,
                                createdAt: 1,
                                updatedAt: 1,
                                videoCount: {
                                    $cond: [{ $isArray: "$videos" }, { $size: "$videos" }, 0],
                                },
                            },
                        },
                    ],
                },
            },
        ]).read("primary");

        return res.status(200).json(playlistPage(result?.playlists ?? [], result, pagination));
    } catch (error) {
        console.error("Get My Playlists Error:", error.name);
        return res.status(500).json({
            success: false,
            message: "Internal server error",
        });
    }
};

const activeCreator = () => [
    // Equality filters also match array elements. Reject malformed legacy
    // owners and visibility arrays before joining or exposing any fields.
    {
        $match: {
            $expr: {
                $and: [
                    { $eq: [{ $type: "$user" }, "objectId"] },
                    { $in: ["$visibility", ["public", "private"]] },
                ],
            },
        },
    },
    {
        $lookup: {
            from: User.collection.name,
            localField: "user",
            foreignField: "_id",
            pipeline: [
                { $match: { $expr: { $eq: ["$isActive", true] } } },
                { $project: { _id: 0, name: 1 } },
            ],
            as: "creator",
        },
    },
    // Exclude playlists without an active creator.
    { $unwind: "$creator" },
];

// Recheck the whole page after video retrieval, including owner and visibility.
// Coordinated playlist writes increment __v. Retry from scratch on a change.
const checkEligibility = async (rows, access) => {
    if (!rows.length) return "current";

    const current = await Playlist.aggregate([
        { $match: { _id: { $in: rows.map((row) => row._id) }, ...access } },
        ...activeCreator(),
        { $project: { user: 1, visibility: 1, __v: 1, creator: "$creator.name" } },
    ]).read("primary");
    if (current.length !== rows.length) return "missing";
    const byId = new Map(current.map((row) => [String(row._id), row]));
    return rows.every((row) => {
        const match = byId.get(String(row._id));
        return match && match.user.equals(row.user) &&
            match.visibility === row.visibility && match.__v === row.__v &&
            (row.creator === undefined || match.creator === row.creator);
    }) ? "current" : "changed";
};

const readConflict = (res) => res.status(409).json({
    success: false,
    message: "Playlist data changed. Please retry.",
});

const isVideoId = (id) => id instanceof mongoose.Types.ObjectId;

const getPublicPlaylists = async (req, res) => {
    try {
        const pagination = getPlaylistPagination(req.query);
        if (pagination.error) {
            return res.status(400).json({ success: false, message: pagination.error });
        }

        for (let attempt = 0; attempt < 2; attempt++) {
            const [result] = await Playlist.aggregate([
                { $match: { visibility: "public" } },
                { $sort: { updatedAt: -1, _id: -1 } },
                ...activeCreator(),
                {
                    $facet: {
                        metadata: [{ $count: "totalPlaylists" }],
                        playlists: [
                            { $skip: pagination.skip },
                            { $limit: pagination.limit },
                            {
                                $project: {
                                    _id: 1,
                                    name: 1,
                                    description: 1,
                                    visibility: 1,
                                    creator: "$creator.name",
                                    createdAt: 1,
                                    updatedAt: 1,
                                    user: 1,
                                    __v: 1,
                                    videoIds: "$videos.video",
                                },
                            },
                        ],
                    },
                },
            ]).read("primary");

            const rows = result?.playlists ?? [];
            for (const row of rows) {
                row.videoIds = Array.isArray(row.videoIds) ? row.videoIds.filter(isVideoId) : [];
            }
            const ids = new Set(rows.flatMap((row) => row.videoIds.map(String)));
            const videos = ids.size
                ? await Video.find({ _id: { $in: [...ids] }, ...publishedOnly })
                    .read("primary")
                    .select("_id thumbnail")
                    .lean()
                : [];
            if (await checkEligibility(rows, { visibility: "public" }) !== "current") {
                continue;
            }
            const thumbnails = new Map(videos.map((video) => [String(video._id), video.thumbnail]));

            const playlists = rows.map((row) => {
                // The batch lookup can return videos in any order.
                const visible = row.videoIds.map(String).filter((id) => thumbnails.has(id));
                return {
                    _id: row._id,
                    name: row.name,
                    description: row.description,
                    visibility: row.visibility,
                    creator: row.creator,
                    createdAt: row.createdAt,
                    updatedAt: row.updatedAt,
                    videoCount: visible.length,
                    thumbnail: thumbnails.get(visible[0]) ?? null,
                };
            });

            return res.status(200).json(playlistPage(playlists, result, pagination));
        }
        return readConflict(res);
    } catch (error) {
        console.error("Get Public Playlists Error:", error.name);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

const getPlaylistById = async (req, res) => {
    try {
        const { id } = req.params;
        if (!mongoose.isObjectIdOrHexString(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid playlist ID",
            });
        }

        const pagination = getPlaylistPagination(req.query, "20", 100);
        if (pagination.error) {
            return res.status(400).json({
                success: false,
                message: pagination.error,
            });
        }

        const { page: currentPage, limit: pageLimit, skip } = pagination;
        const access = req.user
            ? { $or: [{ visibility: "public" }, { user: req.user._id }] }
            : { visibility: "public" };

        for (let attempt = 0; attempt < 2; attempt++) {
            const playlist = await Playlist.findOne({ _id: id, ...access })
                .read("primary")
                .select("name description user visibility createdAt updatedAt __v videos.video")
                .lean();

            if (!playlist) {
                return res.status(404).json({
                    success: false,
                    message: "Playlist not found",
                });
            }

            // One bounded lookup. MongoDB does not preserve the order of $in IDs.
            const ids = Array.isArray(playlist.videos)
                ? playlist.videos.map((entry) => entry?.video).filter(isVideoId)
                : [];
            const published = ids.length
                ? await Video.find({ _id: { $in: ids }, ...publishedOnly })
                    .read("primary")
                    .select(publicVideoFields)
                    .lean()
                : [];
            const eligibility = await checkEligibility([playlist], access);
            if (eligibility === "changed") continue;
            if (eligibility === "missing") {
                return res.status(404).json({ success: false, message: "Playlist not found" });
            }
            const byId = new Map(published.map((video) => [String(video._id), video]));
            const visible = ids.map((id) => byId.get(String(id))).filter(Boolean);
            const videos = visible.slice(skip, skip + pageLimit);
            const totalPages = Math.ceil(visible.length / pageLimit);

            return res.status(200).json({
                success: true,
                count: videos.length,
                pagination: {
                    currentPage,
                    limit: pageLimit,
                    totalVideos: visible.length,
                    totalPages,
                    hasNextPage: currentPage < totalPages,
                    hasPrevPage: totalPages > 0 && currentPage > 1,
                },
                playlist: {
                    _id: playlist._id,
                    name: playlist.name,
                    description: playlist.description,
                    visibility: playlist.visibility,
                    createdAt: playlist.createdAt,
                    updatedAt: playlist.updatedAt,
                    isOwner: Boolean(req.user && req.user._id.equals(playlist.user)),
                    videoCount: visible.length,
                    videos,
                },
            });
        }
        return readConflict(res);
    } catch (error) {
        console.error("Get Playlist Error:", error.name);
        return res.status(500).json({
            success: false,
            message: "Internal server error",
        });
    }
};

const updatePlaylist = async (req, res) => {
    const { id } = req.params;
    if (!mongoose.isObjectIdOrHexString(id)) {
        return res.status(400).json({
            success: false,
            message: "Invalid playlist ID",
        });
    }

    const { fields, error } = validatePlaylistFields(req.body, true);
    if (error) {
        return res.status(400).json({ success: false, message: error });
    }

    const owned = { _id: id, ...ownedBy(req.user._id) };
    const notFound = () => res.status(404).json({
        success: false,
        message: "Playlist not found",
    });

    try {
        const current = await Playlist.findOne(owned).select("__v").lean();
        if (!current) {
            return notFound();
        }

        // Query updates need an explicit version check and increment.
        const playlist = await Playlist.findOneAndUpdate(
            { ...owned, __v: current.__v },
            { $set: fields, $inc: { __v: 1 } },
            { runValidators: true, returnDocument: "after" }
        )
            .select("_id name description visibility createdAt updatedAt")
            .lean();

        if (!playlist) {
            if (!await Playlist.exists(owned)) {
                return notFound();
            }
            return res.status(409).json({
                success: false,
                message: "Playlist changed during update. Reload and try again.",
            });
        }

        return res.status(200).json({
            success: true,
            message: "Playlist updated successfully",
            playlist,
        });
    } catch (error) {
        if (error.name === "ValidationError") {
            return res.status(400).json({
                success: false,
                message: "Invalid playlist fields",
            });
        }

        console.error("Update Playlist Error:", error.name);
        return res.status(500).json({
            success: false,
            message: "Internal server error",
        });
    }
};

const deletePlaylist = async (req, res) => {
    const { id } = req.params;
    if (!mongoose.isObjectIdOrHexString(id)) {
        return res.status(400).json({
            success: false,
            message: "Invalid playlist ID",
        });
    }

    try {
        const result = await Playlist.deleteOne({
            _id: id,
            ...ownedBy(req.user._id),
        });

        if (result.deletedCount !== 1) {
            return res.status(404).json({
                success: false,
                message: "Playlist not found",
            });
        }

        return res.status(200).json({
            success: true,
            message: "Playlist deleted successfully",
        });
    } catch (error) {
        console.error("Delete Playlist Error:", error.name);
        return res.status(500).json({
            success: false,
            message: "Internal server error",
        });
    }
};

const videoMutation = (operation) => async (req, res) => {
    const { id, videoId } = req.params;
    if (!mongoose.isObjectIdOrHexString(id) || !mongoose.isObjectIdOrHexString(videoId)) {
        return res.status(400).json({
            success: false,
            message: "Invalid playlist or video ID",
        });
    }

    const owned = { _id: id, ...ownedBy(req.user._id) };
    try {
        const { status, message } = await operation(owned, videoId);
        return res.status(status).json({ success: status < 400, message });
    } catch (error) {
        if (error instanceof UnavailableVideoError) {
            return res.status(404).json({ success: false, message: "Video not found" });
        }
        if (error instanceof PlaylistConflictError ||
            error.code === 112 || error.name === "VersionError") {
            return res.status(409).json({
                success: false,
                message: "Playlist changed during update. Reload and try again.",
            });
        }
        console.error("Playlist Video Error:", error.name);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

class UnavailableVideoError extends Error {}
class PlaylistConflictError extends Error {}

// A snapshot read alone cannot conflict with a concurrent video deletion.
// Make a real write, then undo it in the same transaction. The video stays
// locked through commit, with no lasting field, timestamp or counter change.
const lockPublishedVideo = async (videoId, session) => {
    const _id = new mongoose.Types.ObjectId(videoId);
    const guard = new mongoose.Types.ObjectId();
    const locked = await Video.collection.updateOne(
        { _id, ...publishedOnly, _playlistGuard: { $exists: false } },
        { $set: { _playlistGuard: guard } },
        { session }
    );
    if (!locked.matchedCount) {
        throw new UnavailableVideoError();
    }

    const restored = await Video.collection.updateOne(
        { _id, _playlistGuard: guard },
        { $unset: { _playlistGuard: "" } },
        { session }
    );
    if (!restored.modifiedCount) {
        throw new Error("Playlist guard cleanup failed");
    }
};

// Recover space from legacy unavailable entries only when the list is full.
// The following append owns the single version and timestamp change.
const reclaimPlaylistSpace = async (owned, entries, session) => {
    const available = await Video.find({
        _id: { $in: entries.map((entry) => entry.video) },
        ...publishedOnly,
    }).select("_id").session(session).lean();

    // Count stored slots, including legacy duplicates. Never deduplicate
    // published entries or pull anything if the append still cannot fit.
    const published = new Set(available.map((video) => String(video._id)));
    const retained = entries.filter((entry) => published.has(String(entry.video)));
    if (retained.length >= Playlist.MAX_PLAYLIST_VIDEOS) {
        return false;
    }

    await Playlist.updateOne(
        owned,
        { $pull: { videos: { video: { $nin: available.map((v) => v._id) } } } },
        { session, timestamps: false }
    );
    return true;
};

const addVideoToPlaylist = videoMutation(async (owned, videoId) => {
    const capacity = Playlist.MAX_PLAYLIST_VIDEOS;
    const published = { _id: videoId, ...publishedOnly };

    return mongoose.connection.transaction(async (session) => {
        // A dotted projection drops null/scalar entries. Keep complete slots
        // and one extra slot to detect oversized arrays without fetching them all.
        const playlist = await Playlist.findOne(owned)
            .select({ _id: 1, videos: { $slice: capacity + 1 } }).session(session).lean();
        if (!playlist) {
            return { status: 404, message: "Playlist not found" };
        }
        if (!await Video.exists(published).session(session)) {
            throw new UnavailableVideoError();
        }

        if (!Array.isArray(playlist.videos) ||
            playlist.videos.some((entry) => !isVideoId(entry?.video))) {
            return { status: 409, message: "Playlist contains invalid video entries" };
        }
        if (playlist.videos.some((entry) => entry.video.equals(videoId))) {
            return { status: 409, message: "Video already in playlist" };
        }
        // Leave oversized legacy arrays intact for explicit review.
        if (playlist.videos.length > capacity ||
            playlist.videos.length === capacity &&
            !await reclaimPlaylistSpace(owned, playlist.videos, session)) {
            return { status: 409, message: `Playlist cannot exceed ${capacity} videos` };
        }

        const result = await Playlist.updateOne(
            {
                ...owned,
                "videos.video": { $ne: videoId },
                [`videos.${capacity - 1}`]: { $exists: false },
            },
            {
                $push: { videos: { video: videoId, addedAt: new Date() } },
                $inc: { __v: 1 },
            },
            { session, runValidators: true }
        );

        if (!result.matchedCount) {
            // Abort any provisional capacity cleanup too.
            throw new PlaylistConflictError();
        }

        await lockPublishedVideo(videoId, session);
        return { status: 201, message: "Video added to playlist" };
    });
});

const removeVideoFromPlaylist = videoMutation(async (owned, videoId) => {
    const result = await Playlist.updateOne(
        { ...owned, "videos.video": videoId },
        {
            $pull: { videos: { video: videoId } },
            $inc: { __v: 1 },
        }
    );

    if (!result.matchedCount) {
        const exists = await Playlist.exists(owned);
        return {
            status: 404,
            message: exists ? "Video not in playlist" : "Playlist not found",
        };
    }
    return { status: 200, message: "Video removed from playlist" };
});

module.exports = {
    createPlaylist,
    getMyPlaylists,
    getPublicPlaylists,
    getPlaylistById,
    updatePlaylist,
    deletePlaylist,
    addVideoToPlaylist,
    removeVideoFromPlaylist,
};
