// Plain MongoDB equality also matches array elements in malformed legacy rows.
const publishedOnly = {
    isPublished: true,
    $expr: { $eq: ["$isPublished", true] },
};

const publicVideoFields =
    "_id legacyId title description category creator duration thumbnail videoUrl " +
    "views likes uploaded featured trending isPublished createdAt updatedAt";

// Aggregations join the video under "video" before counting and paging.
const publishedJoin = {
    "video.isPublished": true,
    // Keep the scalar comparison on the joined value. MongoDB 9.0.4 can
    // discard valid rows with a bare field comparison after lookup/unwind.
    $expr: { $eq: [{ $ifNull: ["$video.isPublished", false] }, true] },
};
const joinedVideoFields = Object.fromEntries(
    publicVideoFields.split(" ").map(field => ["video." + field, 1])
);

module.exports = { publishedOnly, publicVideoFields, publishedJoin, joinedVideoFields };
