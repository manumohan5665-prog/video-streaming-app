const mongoose = require("mongoose");
const Video = require("../models/Video");
const { publishedOnly } = require("./publicVideo");

class UnavailableVideoError extends Error {}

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

async function withPublishedVideo(id, write) {
    return mongoose.connection.transaction(async session => {
        if (!await Video.exists({ _id: id, ...publishedOnly }).session(session)) return undefined;
        await lockPublishedVideo(id, session);
        return write(session);
    });
}

module.exports = { UnavailableVideoError, lockPublishedVideo, withPublishedVideo };
