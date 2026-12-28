const { test } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const Playlist = require("../models/Playlist");
const Video = require("../models/Video");
const User = require("../models/User");
const api = require("../controllers/playlistController");
const admin = require("../controllers/videoController");
const audit = require("../seed/auditPlaylists");
const router = require("../routes/playlistRoutes");
const protect = require("../middleware/authMiddleware");
const limits = require("../middleware/rateLimiter");
const { getPagination } = require("../utils/pagination");

// Exercise Mongoose casting, timestamps and transaction cleanup above a fake driver.
test("addition propagates one session and ends it on success and write conflict", async (t) => {
    let conflict = false;
    let ended = 0;
    // Mongoose clones plain option objects. Driver sessions are class instances.
    class MockSession {
        async withTransaction(callback) { return callback(); }
        async endSession() { ended++; }
    }
    const session = new MockSession();
    t.mock.method(mongoose.connection, "startSession", async () => session);
    const operations = [];
    t.mock.method(Playlist.collection, "findOne", async (filter, options) => {
        operations.push(["owner", options.session]);
        return { videos: [] };
    });
    t.mock.method(Video.collection, "findOne", async (filter, options) => {
        operations.push(["published", options.session]);
        return { _id: video };
    });
    const append = t.mock.method(Playlist.collection, "updateOne", async (_, update, options) => {
        operations.push(["append", options.session]);
        return { matchedCount: 1 };
    });
    t.mock.method(Video.collection, "updateOne", async (_, update, options) => {
        operations.push([update.$set ? "lock" : "restore", options.session]);
        if (conflict) throw Object.assign(new Error("write conflict"), { code: 112 });
        return { matchedCount: 1, modifiedCount: 1 };
    });
    for (const expected of [201, 409]) {
        const res = response();
        await api.addVideoToPlaylist(request, res);
        assert.equal(res.code, expected);
        assert.equal(res.replies, 1);
        conflict = true;
    }
    assert.equal(ended, 2);
    const projection = Playlist.collection.findOne.mock.calls[0].arguments[1].projection;
    assert.deepEqual(projection.videos, { $slice: Playlist.MAX_PLAYLIST_VIDEOS + 1 });
    assert.deepEqual(operations.map(([name]) => name), [
        "owner", "published", "append", "lock", "restore",
        "owner", "published", "append", "lock",
    ]);
    for (const [, actual] of operations) assert.equal(actual, session);
    const [filter, update] = append.mock.calls[0].arguments;
    assert.ok(filter.user.equals(user));
    assert.ok(filter["videos.video"].$ne.equals(video));
    assert.equal(filter["videos.99"].$exists, false);
    assert.equal(update.$inc.__v, 1);
    assert.ok(update.$set.updatedAt instanceof Date);
    assert.ok(update.$push.videos.video.equals(video));
    assert.ok(update.$push.videos.addedAt instanceof Date);
});

const id = () => new mongoose.Types.ObjectId();
const user = id();
const video = id();
const row = { _id: id(), user, visibility: "public", __v: 3, creator: "Creator" };
const request = {
    params: { id: String(row._id), videoId: String(video) },
    user: { _id: user },
    query: {},
};
const response = () => ({
    replies: 0,
    status(code) { this.code = code; return this; },
    json(body) { this.replies++; this.body = body; return this; },
});
const query = (value) => ({
    read(mode) { assert.equal(mode, "primary"); return this; },
    select() { return this; },
    session(session) { assert.ok(session); return this; },
    lean() { return value; },
    then(resolve) { resolve(value); },
});

test("playlist schema, pagination and private defaults", async () => {
    const playlist = new Playlist({ name: "Test", user });
    await playlist.validate();
    assert.equal(playlist.visibility, "private");
    playlist.videos = [{ video }, { video }];
    await assert.rejects(playlist.validate(), /duplicate/);
    playlist.videos = Array.from({ length: 101 }, () => ({ video: id() }));
    await assert.rejects(playlist.validate(), /100/);
    assert.deepEqual(getPagination(), { page: 1, limit: 12, skip: 0 });
    assert.ok(getPagination("1", "51").error);
    assert.equal(getPagination("2", "100", 100).skip, 100);
});

test("route precedence, shared quotas, optional and required authentication", async () => {
    const routes = router.stack.map((layer) => layer.route);
    assert.deepEqual(routes.slice(0, 3).map((r) => r.path), ["/me", "/public", "/:id"]);
    for (const route of routes) {
        const handlers = route.stack.map((layer) => layer.handle);
        assert.ok(handlers.includes(route.methods.get
            ? limits.interactionReadLimiter : limits.interactionLimiter));
        if (!route.methods.get || route.path === "/me") assert.ok(handlers.includes(protect));
    }
    const optional = routes[1].stack[1].handle;
    let guests = 0;
    optional({ headers: {} }, response(), () => guests++);
    assert.equal(guests, 1);
    for (const middleware of [optional, protect]) {
        const res = response();
        await middleware({ headers: { authorization: "invalid" } }, res, assert.fail);
        assert.equal(res.code, 401);
    }
    const res = response();
    await protect({ headers: {} }, res, assert.fail);
    assert.equal(res.code, 401);
});

test("discovery discards a stale page and recomputes totals and first visible thumbnail", async (t) => {
    const second = id();
    const page = (n) => [{
        metadata: [{ totalPlaylists: n }],
        playlists: [{ ...row, name: String(n), videoIds: [id(), video, second] }],
    }];
    const results = [page(2), [], page(1), [row]];
    t.mock.method(Playlist, "aggregate", (pipeline) => {
        assert.equal(pipeline[0].$match.visibility, "public");
        const join = pipeline.find((s) => s.$lookup).$lookup;
        assert.deepEqual(join.pipeline[0].$match.$expr.$eq, ["$isActive", true]);
        return query(results.shift());
    });
    const find = t.mock.method(Video, "find", (filter) => {
        assert.deepEqual(filter.$expr.$eq, ["$isPublished", true]);
        return query([{ _id: second, thumbnail: "B" }, { _id: video, thumbnail: "A" }]);
    });
    const res = response();
    await api.getPublicPlaylists(request, res);
    assert.equal(res.code, 200);
    assert.equal(res.body.pagination.totalPlaylists, 1);
    const [item] = res.body.playlists;
    assert.equal(item.name, "1");
    assert.equal(item.thumbnail, "A");
    assert.equal(item.videoCount, 2);
    assert.ok(!("user" in item || "__v" in item));
    assert.equal(find.mock.callCount(), 2);
});

test("detail denies lost eligibility, retries version changes and preserves owner access", async (t) => {
    const owned = { ...row, visibility: "private", videos: [{ video: id() }, { video }] };
    t.mock.method(Playlist, "findOne", () => query(owned));
    t.mock.method(Video, "find", () => query([{ _id: video }]));
    const replies = [[], [{ ...owned, __v: 4 }], [owned]];
    t.mock.method(Playlist, "aggregate", (pipeline) => {
        assert.equal(pipeline[0].$match.$or[1].user, user);
        return query(replies.shift());
    });
    const denied = response();
    await api.getPlaylistById(request, denied);
    assert.equal(denied.code, 404);
    assert.ok(!denied.body.playlist);
    const res = response();
    await api.getPlaylistById(request, res);
    assert.equal(res.body.playlist.isOwner, true);
    assert.equal(res.body.pagination.totalVideos, 1);
    assert.equal(res.body.playlist.videos[0]._id, video);
});

test("repeated discovery changes stop after two attempts without returning data", async (t) => {
    const aggregate = t.mock.method(Playlist, "aggregate", (pipeline) =>
        query(pipeline.some((stage) => stage.$facet)
            ? [{ playlists: [{ ...row, videoIds: [] }] }] : []));
    const res = response();
    await api.getPublicPlaylists(request, res);
    assert.equal(res.code, 409);
    assert.equal(aggregate.mock.callCount(), 4);
    assert.ok(!res.body.playlists);
});

test("authenticated requests reject inactive and stale accounts", async (t) => {
    const jwt = require("jsonwebtoken");
    t.mock.method(jwt, "verify", () => ({ id: String(user), tokenVersion: 1 }));
    let account;
    t.mock.method(User, "findById", () => ({ select: () => account }));
    for (const [active, version, expected] of [[false, 1, 403], [true, 2, 401], [true, 1, 200]]) {
        account = { _id: user, isActive: active, tokenVersion: version };
        const res = response();
        await protect({ headers: { authorization: "Bearer mock" } }, res, () => res.status(200));
        assert.equal(res.code, expected);
    }
});

test("full playlists reclaim only unavailable slots in the append session", async (t) => {
    const entries = Array.from({ length: 100 }, () => ({ video: id() }));
    const session = {};
    const available = entries.map((entry) => ({ _id: entry.video }));
    t.mock.method(mongoose.connection, "transaction", (fn) => fn(session));
    t.mock.method(Playlist, "findOne", () => query({ videos: entries }));
    t.mock.method(Video, "exists", () => query(true));
    t.mock.method(Video, "find", () => query(available));
    t.mock.method(Video.collection, "updateOne", () => ({ matchedCount: 1, modifiedCount: 1 }));
    const writes = [];
    t.mock.method(Playlist, "updateOne", (_, update, options) => {
        assert.equal(options.session, session);
        writes.push({ update, options });
        return { matchedCount: 1 };
    });
    const full = response();
    await api.addVideoToPlaylist(request, full);
    assert.equal(full.code, 409);
    assert.equal(writes.length, 0);
    available.pop();
    const res = response();
    await api.addVideoToPlaylist(request, res);
    assert.equal(res.code, 201);
    assert.equal(writes.length, 2);
    assert.equal(writes[0].options.timestamps, false);
    assert.deepEqual(writes[0].update.$pull.videos.video.$nin, available.map((v) => v._id));
    assert.equal(writes[1].update.$inc.__v, 1);
});

test("add retries use one session per attempt, one response and reversible guard writes", async (t) => {
    let session;
    let entries = [];
    let fail = false;
    const writes = [];
    t.mock.method(mongoose.connection, "transaction", async (fn) => {
        await fn(session = {});
        return fn(session = {});
    });
    t.mock.method(Playlist, "findOne", () => query({ videos: entries }));
    t.mock.method(Video, "exists", () => query(true));
    t.mock.method(Playlist, "updateOne", (filter, update, options) => {
        assert.equal(options.session, session);
        assert.equal(filter.user, user);
        assert.equal(filter["videos.99"].$exists, false);
        assert.equal(filter["videos.video"].$ne, String(video));
        assert.equal(update.$inc.__v, 1);
        return { matchedCount: 1 };
    });
    t.mock.method(Video.collection, "updateOne", (filter, update, options) => {
        assert.equal(options.session, session);
        writes.push(update);
        if (update.$unset) {
            assert.equal(filter._playlistGuard, writes.at(-2).$set._playlistGuard);
            return { modifiedCount: fail ? 0 : 1 };
        }
        return { matchedCount: 1 };
    });
    const res = response();
    await api.addVideoToPlaylist(request, res);
    assert.equal(res.code, 201);
    assert.equal(res.replies, 1);
    assert.equal(writes.length, 4);
    for (const write of writes) {
        assert.deepEqual(Object.keys(write.$set ?? write.$unset), ["_playlistGuard"]);
    }
    fail = true;
    t.mock.method(console, "error", () => {});
    const aborted = response();
    await api.addVideoToPlaylist(request, aborted);
    assert.equal(aborted.code, 500);
    assert.equal(aborted.replies, 1);
    for (entries of [[null], [{ video }], Array.from({ length: 101 }, () => ({ video: id() }))]) {
        const denied = response();
        await api.addVideoToPlaylist(request, denied);
        assert.equal(denied.code, 409);
    }
});

test("admin deletion and unpublish propagate cleanup failure out of the transaction", async (t) => {
    const session = {};
    let failures = 0;
    t.mock.method(console, "error", () => {});
    t.mock.method(mongoose.connection, "transaction", async (fn) => {
        try { return await fn(session); }
        catch (error) { failures++; throw error; }
    });
    t.mock.method(Video, "findByIdAndUpdate", (_, update, options) => {
        assert.equal(options.session, session);
        return { select: () => ({}) };
    });
    t.mock.method(Video, "findByIdAndDelete", (_, options) => {
        assert.equal(options.session, session);
        return {};
    });
    const cleanup = t.mock.method(Playlist, "updateMany", (filter, update, options) => {
        assert.equal(options.session, session);
        assert.equal(update.$inc.__v, 1);
        assert.equal(update.$pull.videos.video, filter["videos.video"]);
        throw new Error("mock cleanup failure");
    });
    for (const handler of [admin.updateVideo, admin.deleteVideo]) {
        const res = response();
        await handler({ ...request, body: { isPublished: false } }, res);
        assert.equal(res.code, 500);
        assert.equal(res.replies, 1);
    }
    assert.equal(cleanup.mock.callCount(), 2);
    assert.equal(failures, 2);
});

test("admin lifecycle casts targeted cleanup with a version and timestamp in-session", async (t) => {
    class MockSession {}
    const session = new MockSession();
    t.mock.method(mongoose.connection, "transaction", (fn) => fn(session));
    const writes = [];
    for (const method of ["findOneAndUpdate", "findOneAndDelete"]) {
        t.mock.method(Video.collection, method, async (...args) => {
            writes.push(args.at(-1).session);
            return { _id: video, isPublished: false };
        });
    }
    const cleanup = t.mock.method(Playlist.collection, "updateMany", async (_, update, options) => {
        writes.push(options.session);
        return { modifiedCount: 3 };
    });
    for (const name of ["Like", "Favorite", "WatchLater", "WatchHistory"]) {
        t.mock.method(mongoose.model(name).collection, "deleteMany", async (_, options) => {
            writes.push(options.session);
            return { deletedCount: 1 };
        });
    }
    for (const handler of [admin.updateVideo, admin.deleteVideo]) {
        const res = response();
        await handler({ params: { id: String(video) }, body: { isPublished: false } }, res);
        assert.equal(res.code, 200);
        assert.equal(res.replies, 1);
    }
    assert.equal(writes.length, 8);
    for (const actual of writes) assert.equal(actual, session);
    assert.equal(cleanup.mock.callCount(), 2);
    for (const call of cleanup.mock.calls) {
        const [filter, update] = call.arguments;
        assert.ok(filter["videos.video"].equals(video));
        assert.ok(update.$pull.videos.video.equals(video));
        assert.equal(update.$inc.__v, 1);
        assert.ok(update.$set.updatedAt instanceof Date);
    }
});

test("audit classifies raw legacy values with bounded read-only queries", async () => {
    const addedAt = new Date();
    const rows = Array.from({ length: 26 }, () => ({
        user, visibility: "public", __v: 0, videos: [],
    }));
    rows[0] = { user: id(), videos: [null, { video, addedAt }, { video, addedAt }] };
    rows[1].videos = Array.from({ length: 501 }, () => ({ video: id(), addedAt }));
    rows[2].videos = null;
    rows[3].user = id();
    const malformed = id();
    rows[3].videos = [{ video: malformed, addedAt }];
    const collections = {
        [Playlist.collection.name]: rows,
        [User.collection.name]: [{ _id: user, isActive: false }, { _id: rows[3].user, isActive: [true] }],
        [Video.collection.name]: [{ _id: video, isPublished: false }, { _id: malformed, isPublished: [true] }],
    };
    let reads = 0;
    const summary = await audit({ collection: (name) => ({
        find(filter) {
            reads++;
            const ids = filter._id?.$in;
            if (!ids) return collections[name];
            assert.ok(ids.length <= 500);
            return collections[name].filter((doc) => ids.includes(doc._id));
        },
    }) });
    assert.equal(reads, 5);
    assert.equal(summary.inspected, 26);
    assert.deepEqual(summary.warnings, { deactivatedOwners: 24, unpublishedVideos: 2 });
    assert.deepEqual(summary.violations, {
        missingOwners: 1, invalidOwnerFlags: 1, missingVideos: 501, invalidPublicationFlags: 1,
        duplicateReferences: 1, overCapacity: 1, invalidVisibility: 1, invalidVideoArrays: 1,
        malformedEntries: 1, invalidAdditionTimes: 1, invalidVersions: 1,
    });
});
