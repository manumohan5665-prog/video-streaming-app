const mongoose = require("mongoose");
const Video = require("../models/Video");
const { getPagination } = require("../utils/pagination");
const { publicVideoFields } = require("../utils/publicVideo");

const projection = Object.fromEntries(publicVideoFields.split(" ").map(field => [field, 1]));
// Legacy arrays and missing flags are neither drafts nor published videos.
const validPublication = { $expr: { $eq: [{ $type: "$isPublished" }, "bool"] } };

async function listVideos(req, res) {
    const { page, limit, skip, error } = getPagination(req.query.page, req.query.limit);
    const { status = "all" } = req.query;
    if (error || !["all", "published", "draft"].includes(status) ||
        Object.keys(req.query).some(key => !["page", "limit", "status"].includes(key))) {
        return res.status(400).json({ success: false, message: error || "Invalid video query" });
    }

    const filter = { ...validPublication };
    if (status !== "all") filter.isPublished = status === "published";
    const [{ videos, totals }] = await Video.aggregate([
        { $match: filter },
        { $sort: { createdAt: -1, _id: -1 } },
        { $facet: {
            videos: [{ $skip: skip }, { $limit: limit }, { $project: projection }],
            totals: [{ $count: "count" }],
        } },
    ]);
    const totalVideos = totals[0]?.count ?? 0;
    const totalPages = Math.ceil(totalVideos / limit);
    res.json({
        success: true, count: videos.length, videos,
        pagination: {
            currentPage: page, limit, totalVideos, totalPages,
            hasNextPage: page < totalPages, hasPrevPage: totalPages > 0 && page > 1,
        },
    });
}

async function getVideo(req, res) {
    if (!mongoose.isObjectIdOrHexString(req.params.id) || Object.keys(req.query).length) {
        return res.status(400).json({ success: false, message: "Invalid video request" });
    }
    const video = await Video.findOne({ _id: req.params.id, ...validPublication })
        .select(publicVideoFields).lean();
    if (!video) return res.status(404).json({ success: false, message: "Video not found" });
    res.json({ success: true, video });
}

module.exports = { listVideos, getVideo };
