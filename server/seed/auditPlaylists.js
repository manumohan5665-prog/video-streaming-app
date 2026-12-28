const mongoose = require("mongoose");
const Playlist = require("../models/Playlist");
const User = require("../models/User");
const Video = require("../models/Video");

const batchSize = 25;
const isId = (value) => value instanceof mongoose.Types.ObjectId;

// Bound each $in even when a legacy playlist exceeds the schema limit.
const loadFlags = async (collection, ids, field) => {
    const unique = [...new Map(ids.map((id) => [String(id), id])).values()];
    const flags = new Map();
    for (let i = 0; i < unique.length; i += 500) {
        const cursor = collection.find(
            { _id: { $in: unique.slice(i, i + 500) } },
            { projection: { _id: 1, [field]: 1 } }
        );
        for await (const doc of cursor) {
            flags.set(String(doc._id), typeof doc[field] === "boolean" ? doc[field] : null);
        }
    }
    return flags;
};

const inspectBatch = async (db, rows, { violations, warnings }) => {
    const owners = await loadFlags(
        db.collection(User.collection.name),
        rows.map((row) => row.user).filter(isId),
        "isActive"
    );
    const ids = [];
    for (const row of rows) {
        const owner = isId(row.user) ? owners.get(String(row.user)) : undefined;
        if (owner === undefined) violations.missingOwners++;
        else if (owner === null) violations.invalidOwnerFlags++;
        else if (!owner) warnings.deactivatedOwners++;

        if (!["private", "public"].includes(row.visibility)) violations.invalidVisibility++;
        if (!Number.isSafeInteger(row.__v) || row.__v < 0) violations.invalidVersions++;
        if (!Array.isArray(row.videos)) {
            violations.invalidVideoArrays++;
            continue;
        }
        if (row.videos.length > Playlist.MAX_PLAYLIST_VIDEOS) violations.overCapacity++;

        const seen = new Set();
        for (const entry of row.videos) {
            if (!(entry?.addedAt instanceof Date) || !Number.isFinite(entry.addedAt.getTime())) {
                violations.invalidAdditionTimes++;
            }
            if (!isId(entry?.video)) {
                violations.malformedEntries++;
                continue;
            }
            const key = String(entry.video);
            if (seen.has(key)) violations.duplicateReferences++;
            seen.add(key);
            ids.push(entry.video);
        }
    }

    const videos = await loadFlags(db.collection(Video.collection.name), ids, "isPublished");
    for (const id of ids) {
        const published = videos.get(String(id));
        if (published === undefined) violations.missingVideos++;
        else if (published === null) violations.invalidPublicationFlags++;
        else if (!published) warnings.unpublishedVideos++;
    }
};

const auditPlaylists = async (db) => {
    const summary = {
        inspected: 0,
        violations: {
            missingOwners: 0,
            invalidOwnerFlags: 0,
            missingVideos: 0,
            invalidPublicationFlags: 0,
            duplicateReferences: 0,
            overCapacity: 0,
            invalidVisibility: 0,
            invalidVideoArrays: 0,
            malformedEntries: 0,
            invalidAdditionTimes: 0,
            invalidVersions: 0,
        },
        warnings: { deactivatedOwners: 0, unpublishedVideos: 0 },
    };
    const cursor = db.collection(Playlist.collection.name).find({}, {
        projection: { _id: 0, user: 1, visibility: 1, videos: 1, __v: 1 },
        batchSize,
    });
    const rows = [];
    for await (const row of cursor) {
        summary.inspected++;
        rows.push(row);
        if (rows.length === batchSize) {
            await inspectBatch(db, rows, summary);
            rows.length = 0;
        }
    }
    if (rows.length) await inspectBatch(db, rows, summary);
    return summary;
};

const run = async () => {
    require("dotenv").config({ quiet: true });
    if (!process.env.MONGO_URI) throw new Error("Missing database configuration");
    // A separate driver client avoids Mongoose auto-creation of collections and indexes.
    const client = new mongoose.mongo.MongoClient(process.env.MONGO_URI);
    try {
        await client.connect();
        const summary = await auditPlaylists(client.db());
        console.log("VIDTUBE PLAYLIST AUDIT");
        console.log(JSON.stringify(summary, null, 2));
        if (Object.values(summary.violations).some(Boolean)) process.exitCode = 1;
    } finally {
        await client.close();
    }
};

if (require.main === module) {
    run().catch(() => {
        console.error("Playlist audit could not complete. Check database configuration and access.");
        process.exitCode = 2;
    });
}

module.exports = auditPlaylists;
