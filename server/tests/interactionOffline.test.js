const { test } = require("node:test");
const assert = require("node:assert/strict");
const { join } = require("node:path");
const { spawnSync } = require("node:child_process");
const { once } = require("node:events");
const mongoose = require("mongoose");
const { app } = require("../server");
const protect = require("../middleware/authMiddleware");
const { interactionLimiter, interactionReadLimiter } = require("../middleware/rateLimiter");
const { emptyPayload, privateResponse } = require("../middleware/privateInteraction");
const Video = require("../models/Video");
const { getVideoInteractions } = require("../controllers/interactionController");
const { likeVideo, unlikeVideo, getMyLikedVideos } = require("../controllers/likeController");
const { addToFavorites, removeFromFavorites, getMyFavorites } = require("../controllers/favoriteController");
const { addToWatchLater, removeFromWatchLater, getMyWatchLater } = require("../controllers/watchLaterController");
const { recordWatchHistory, getMyWatchHistory, removeWatchHistory,
    clearWatchHistory } = require("../controllers/watchHistoryController");
const models = ["Like", "Favorite", "WatchLater", "WatchHistory"].map(name => mongoose.model(name));
const lists = [getMyLikedVideos, getMyFavorites, getMyWatchLater, getMyWatchHistory];
const id = new mongoose.Types.ObjectId();
const user = { _id: new mongoose.Types.ObjectId() };
const params = { id: String(id), videoId: String(id) };
// Mongoose clones plain option objects. Real sessions are class instances.
class TestSession {
    async withTransaction(run) { return run(); }
}

async function call(handler, overrides = {}) {
    const res = {
        status(code) { this.code = code; return this; },
        set(key, value) { this[key] = value; },
        json(data) { this.data = data; },
    };
    await handler({ user, params, query: {}, ...overrides }, res);
    assert.equal(res.data.success, res.code < 400);
    return res;
}

test("14 routes authenticate before the correct shared quota and reject mutation fields", () => {
    const routes = router => router.stack.filter(layer => layer.route).map(layer => layer.route);
    const videos = routes(require("../routes/videoRoutes")).filter(r =>
        /^\/:id\/(like|favorite|watch-later|history|interactions)$/.test(r.path));
    const users = routes(require("../routes/userRoutes"));
    assert.equal(videos.length, 8);
    assert.equal(users.length, 6);
    for (const route of [...videos, ...users]) {
        const chain = route.stack.map(layer => layer.handle);
        const start = videos.includes(route) ? 1 : 0;
        if (start) assert.equal(chain[0], privateResponse);
        assert.equal(chain[start], protect);
        assert.equal(chain[start + 1], route.methods.get ? interactionReadLimiter : interactionLimiter);
        if (!route.methods.get) assert.equal(chain[start + 2], emptyPayload);
    }
});

test("real HTTP authentication and JSON parser errors are private and structured", async t => {
    const server = app.listen(0, "127.0.0.1");
    t.after(() => new Promise(done => server.close(done)));
    await once(server, "listening");
    for (const [method, path] of [["POST", "videos/x/like"], ["GET", "videos/x/interactions"],
        ["GET", "users/me/likes"], ["DELETE", "users/me/history"]]) {
        for (const body of method === "GET" ? [undefined] : [undefined, "{", "x".repeat(103000)]) {
            const result = await fetch("http://127.0.0.1:" + server.address().port + "/api/" + path,
                { method, headers: { "content-type": "application/json" }, body });
            assert.equal(result.status, !body ? 401 : body === "{" ? 400 : 413);
            assert.equal(result.headers.get("cache-control"), "private, no-store");
            assert.deepEqual(Object.keys(await result.json()).sort(), ["message", "success"]);
        }
    }
});

test("bodyless mutations accept an empty object and reject supplied fields", () => {
    for (const [body, valid] of [[{}, true], [[], false], [{ user: id }, false],
        [{ likes: 2 }, false], [undefined, false]]) {
        let status;
        const res = { status(code) { status = code; return this; }, json() {} };
        emptyPayload({ headers: { "content-length": "2" }, body }, res, () => { status = 200; });
        assert.equal(status, valid ? 200 : 400);
    }
});

test("all interaction models declare unique pairs, owner ordering and video cleanup indexes", () => {
    for (const [i, model] of models.entries()) {
        const indexes = model.schema.indexes();
        assert.ok(indexes.some(([keys, options]) => options.unique &&
            JSON.stringify(keys) === '{"user":1,"video":1}'));
        assert.ok(indexes.some(([keys]) => keys.user === 1 && keys[i === 3 ? "lastWatchedAt" : "createdAt"] === -1));
        assert.ok(indexes.some(([keys]) => Object.keys(keys).length === 1 && keys.video === 1));
    }
});

test("invalid video IDs and pagination fail before any query", async () => {
    for (const handler of [likeVideo, unlikeVideo, addToFavorites, removeFromFavorites, addToWatchLater,
        removeFromWatchLater, recordWatchHistory, removeWatchHistory, getVideoInteractions]) {
        assert.equal((await call(handler, { params: { id: "bad", videoId: "bad" } })).code, 400);
    }
    for (const handler of lists) {
        for (const query of [{ page: "0" }, { limit: "51" }, { page: "10001" },
            { limit: ["1", "2"] }, { page: ["1", "2"] }]) {
            assert.equal((await call(handler, { query })).code, 400);
        }
    }
});

test("collection pipelines scope owners, sort ties and filter scalar publication before paging", async t => {
    for (const [i, handler] of lists.entries()) {
        const aggregate = t.mock.method(models[i], "aggregate", async () => []);
        const result = await call(handler, { query: { user: "other", page: "2", limit: "3" } });
        assert.equal(result.code, 200);
        assert.deepEqual(result.data.videos, []);
        assert.equal(result.data.pagination.totalPages, 0);
        const [pipeline] = aggregate.mock.calls[0].arguments;
        assert.deepEqual(pipeline[0].$match, { user: user._id });
        assert.deepEqual(pipeline[1].$sort, { [i === 3 ? "lastWatchedAt" : "createdAt"]: -1, _id: -1 });
        assert.equal(pipeline[2].$lookup.from, Video.collection.name);
        assert.equal(pipeline[3].$unwind, "$video");
        assert.deepEqual(pipeline[4].$match, {
            "video.isPublished": true,
            $expr: { $eq: [{ $ifNull: ["$video.isPublished", false] }, true] },
        });
        const { videos, metadata } = pipeline[5].$facet;
        assert.equal(metadata[0].$count, "totalVideos");
        assert.deepEqual(videos.slice(0, 2), [{ $skip: 3 }, { $limit: 3 }]);
        const projection = videos[2].$project;
        assert.equal(projection["video.title"], 1);
        for (const key of ["user", "video", "video.addedBy", "video.internal", "video.__v", "video._playlistGuard"]) {
            assert.ok(!projection[key]);
        }
    }
});

test("status returns only the signed-in user's flags and watch metadata", async t => {
    const video = t.mock.method(Video.collection, "findOne", async () => ({ _id: id }));
    const time = new Date();
    for (const [i, model] of models.entries()) {
        t.mock.method(model.collection, "findOne", async (filter, options) => {
            assert.deepEqual(filter, { user: user._id, video: id });
            if (i !== 3) return i === 1 ? null : { _id: id };
            assert.deepEqual(options.projection, { watchCount: 1, lastWatchedAt: 1, _id: 0 });
            return { watchCount: 4, lastWatchedAt: time };
        });
    }
    const result = await call(getVideoInteractions);
    assert.deepEqual(video.mock.calls[0].arguments[0].$expr.$eq, ["$isPublished", true]);
    assert.equal(result["Cache-Control"], "private, no-store");
    assert.deepEqual(result.data.interactions, { isLiked: true, isFavorite: false, isWatchLater: true,
        hasWatched: true, watchCount: 4, lastWatchedAt: time });
});

test("status withholds personal data if publication changes during relationship reads", async t => {
    let published = true;
    t.mock.method(Video.collection, "findOne", async filter => {
        assert.deepEqual(filter.$expr.$eq, ["$isPublished", true]);
        return published ? { _id: id } : null;
    });
    for (const model of models) {
        t.mock.method(model.collection, "findOne", async () => {
            published = false;
            return { _id: id, watchCount: 3 };
        });
    }
    const result = await call(getVideoInteractions);
    assert.equal(result.code, 404);
    assert.deepEqual(result.data, { success: false, message: "Video not found" });
});

test("individual removal and clear history never use a supplied account ID", async t => {
    for (const [index, handler] of [[1, removeFromFavorites], [2, removeFromWatchLater], [3, removeWatchHistory]]) {
        const drop = t.mock.method(models[index].collection, "findOneAndDelete", async () => null);
        assert.equal((await call(handler, { query: { user: id } })).code, 200);
        assert.deepEqual(drop.mock.calls[0].arguments[0], { user: user._id, video: id });
    }
    const clear = t.mock.method(models[3].collection, "deleteMany", async () => ({ deletedCount: 2 }));
    assert.equal((await call(clearWatchHistory, { body: { user: id } })).data.deletedCount, 2);
    assert.deepEqual(clear.mock.calls[0].arguments[0], { user: user._id });
});

test("like and unlike share the counter session and enforce the decrement floor", async t => {
    const session = new TestSession();
    session.endSession = t.mock.fn();
    t.mock.method(mongoose, "startSession", async () => session);
    const read = t.mock.method(Video.collection, "findOne", async () => ({ _id: id, likes: 1 }));
    t.mock.method(models[0].collection, "findOne", async () => null);
    const insert = t.mock.method(models[0].collection, "insertOne", async () => ({ insertedId: id }));
    const remove = t.mock.method(models[0].collection, "findOneAndDelete", async () => ({ _id: id }));
    const update = t.mock.method(Video.collection, "findOneAndUpdate", async () => ({ likes: 1 }));
    assert.equal((await call(likeVideo)).code, 201);
    assert.equal((await call(unlikeVideo)).code, 200);
    for (const op of [insert, remove, read]) assert.equal(op.mock.calls[0].arguments[1].session, session);
    for (const [i, op] of update.mock.calls.entries()) {
        const [filter, change, options] = op.arguments;
        assert.equal(options.session, session);
        assert.deepEqual(filter.$expr.$eq, ["$isPublished", true]);
        if (i) assert.deepEqual(filter.likes, { $gt: 0 });
        assert.deepEqual(change, { $inc: { likes: i ? -1 : 1 } });
    }
    assert.equal(update.mock.callCount(), 2);
    assert.equal(session.endSession.mock.callCount(), 2);
});

test("history increments only personal watches with monotonic time and reversible guard", async t => {
    const session = new TestSession();
    t.mock.method(mongoose.connection, "transaction", run => run(session));
    t.mock.method(Video.collection, "findOne", async () => ({ _id: id }));
    const guard = t.mock.method(Video.collection, "updateOne", async () => ({ matchedCount: 1, modifiedCount: 1 }));
    const write = t.mock.method(models[3].collection, "findOneAndUpdate",
        async () => ({ video: id, watchCount: 1, lastWatchedAt: new Date() }));
    assert.equal((await call(recordWatchHistory)).code, 200);
    const [filter, update, options] = write.mock.calls[0].arguments;
    assert.deepEqual(filter, { user: user._id, video: id });
    assert.deepEqual(update.$inc, { watchCount: 1 });
    assert.ok(update.$max.lastWatchedAt instanceof Date);
    assert.equal(options.session, session);
    assert.equal(options.upsert, true);
    assert.equal(guard.mock.callCount(), 2);
    assert.deepEqual(guard.mock.calls[1].arguments[1], { $unset: { _playlistGuard: "" } });
    for (const op of guard.mock.calls) assert.equal(op.arguments[2].session, session);
});

test("both connected commands reject missing opt-in and supplied database targets before setup", () => {
    for (const suite of ["Integration", "Concurrency"]) {
        for (const env of [{}, { NODE_ENV: "test", VIDTUBE_PLAYLIST_TEST: "local-replica", MONGO_URI: "synthetic" }]) {
            const result = spawnSync(process.execPath, [join(__dirname, "interaction" + suite + ".test.js")], {
                env: { SystemRoot: process.env.SystemRoot || "", ...env }, encoding: "utf8",
                windowsHide: true, timeout: 10000,
            });
            assert.equal(result.status, 1);
            assert.match(result.stderr, /explicit isolated local mode/);
            assert.doesNotMatch(result.stdout, /Temporary playlist data/);
        }
    }
});
