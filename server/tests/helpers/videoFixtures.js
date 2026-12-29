const assert = require("node:assert/strict");

const validVideo = {
    title: "Mountain course",
    description: "A trail guide",
    category: "Travel",
    creator: "Example",
    duration: "03:20",
    thumbnail: "https://example.invalid/cover.jpg",
    videoUrl: "https://www.youtube-nocookie.com/embed/abc123DEF_-",
};

const protectedFields = [
    "_id", "__v", "views", "likes", "legacyId", "addedBy", "createdAt", "updatedAt",
    "_playlistGuard", "unknown",
];

const invalidValues = [
    { title: "ab" }, { title: "x".repeat(151) }, { creator: 4 }, { description: " " },
    { category: "Unknown" }, { duration: "4:61" }, { isPublished: "false" },
    { trending: 1 }, { featured: null }, { uploaded: "invalid" }, { uploaded: 0 },
    { thumbnail: "http://example.invalid/cover" }, { thumbnail: "https://user@example.invalid/a" },
    { videoUrl: "https://example.invalid/embed/abc123DEF_-" },
    { videoUrl: "https://www.youtube.com/watch?v=abc123DEF_-" },
    { videoUrl: "https://www.youtube.com:8080/embed/abc123DEF_-" },
];

function assertPublic(video) {
    const fields = new Set([
        "_id", "legacyId", "title", "description", "category", "creator", "duration",
        "thumbnail", "videoUrl", "views", "likes", "uploaded", "featured", "trending",
        "isPublished", "createdAt", "updatedAt",
    ]);
    assert.ok(video._id && video.title);
    assert.equal(video.isPublished, true);
    for (const key of Object.keys(video)) assert.ok(fields.has(key), "Unexpected public field " + key);
}

module.exports = { validVideo, protectedFields, invalidValues, assertPublic };
