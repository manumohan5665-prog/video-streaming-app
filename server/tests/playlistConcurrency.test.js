const { test } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const Playlist = require("../models/Playlist");
const Video = require("../models/Video");
const User = require("../models/User");
const { localSuite } = require("./helpers/playlistTestSetup");
const ctx = localSuite();

const path = p => "playlists/" + p._id;
const patch = (p, name) => ctx.request("PATCH", path(p), "owner", { name });
const drop = p => ctx.request("DELETE", path(p), "owner");
const lifecycle = (video, deletion) => ctx.request(deletion ? "DELETE" : "PUT",
    "videos/" + video, "admin", deletion ? undefined : { isPublished: false });

async function statuses(requests, expected) {
    const results = await Promise.all(requests);
    assert.deepEqual(results.map(r => r.status).sort(), expected);
}

// One-shot barrier. Restore the method before the competing operation runs.
// Tests run serially in this file and never share a process with other suites.
async function overlap(target, method, start, change, matches = () => true) {
    const original = target[method];
    const reached = Promise.withResolvers();
    const release = Promise.withResolvers();
    target[method] = async function (...args) {
        if (!matches(this)) return original.apply(this, args);
        target[method] = original;
        const result = await original.apply(this, args);
        reached.resolve();
        await release.promise;
        return result;
    };
    const pending = start();
    try {
        await Promise.race([reached.promise, pending.then(() => assert.fail("Barrier missed"))]);
        await change();
    } finally {
        target[method] = original;
        release.resolve();
        await pending;
    }
    return pending;
}

test("duplicate adds, final slot and duplicate removals are atomic", async () => {
    const { ids, playlist, read, add, remove } = ctx;
    const p = await playlist();
    await statuses([add(p, ids[0]), add(p, ids[0])], [201, 409]);
    assert.equal((await read(p)).__v, 1);
    await statuses([remove(p, ids[0]), remove(p, ids[0])], [200, 404]);
    assert.equal((await read(p)).__v, 2);
    assert.deepEqual((await read(p)).videos, []);
    const almost = await playlist("owner", ids.slice(0, 99));
    await statuses([add(almost, ids[99]), add(almost, ids[100])], [201, 409]);
    const full = await read(almost);
    assert.equal(full.videos.length, 100);
    assert.deepEqual(full.videos.slice(0, 99), almost.videos);
    assert.equal(full.__v, 1);
    assert.equal((await add(almost, ids[101])).status, 409);
    assert.deepEqual(await read(almost), full);
});

test("legacy recovery preserves ordered slots and rejects malformed arrays", async () => {
    const { ids, id, playlist, read, add } = ctx;
    const partial = await playlist("owner", [id(), ids[109], ids[0], ids[0]]);
    assert.equal((await add(partial, ids[1])).status, 201);
    assert.deepEqual((await read(partial)).videos.slice(0, 4), partial.videos);
    const full = await playlist("owner", [id(), ids[109], ...ids.slice(0, 98)]);
    assert.equal((await add(full, ids[98])).status, 201);
    const result = await read(full);
    assert.equal(result.__v, 1);
    assert.equal(result.videos.length, 99);
    assert.deepEqual(result.videos.slice(0, 98), full.videos.slice(2));
    for (const videos of [[null], [7], [{}], ids.slice(0, 101).map(ctx.entry)]) {
        const malformed = await playlist("owner", [], { videos });
        assert.equal((await add(malformed, ids[102])).status, 409);
        assert.deepEqual(await read(malformed), malformed);
    }
    for (const unavailable of [id(), ids[109]]) {
        assert.equal((await add(full, unavailable)).status, 404);
    }
    assert.deepEqual(await read(full), result);
});

test("stale PATCH loses to a committed PATCH or deletion", async () => {
    const p = await ctx.playlist();
    const stale = await overlap(Playlist.collection, "findOne", () => patch(p, "stale"),
        async () => assert.equal((await patch(p, "winner")).status, 200));
    assert.equal(stale.status, 409);
    assert.equal((await ctx.read(p)).name, "winner");
    assert.equal((await ctx.read(p)).__v, 1);
    const deleted = await overlap(Playlist.collection, "findOne", () => patch(p, "late"),
        async () => assert.equal((await drop(p)).status, 200));
    assert.equal(deleted.status, 404);
    assert.equal(await ctx.read(p), null);
    const other = await ctx.playlist();
    await statuses(Array.from({ length: 5 }, () => drop(other)), [200, 404, 404, 404, 404]);
});

test("bounded popular video contention preserves exact video BSON and playlist versions", async () => {
    const { ids, playlist, read, add } = ctx;
    const video = () => Video.collection.findOne({ _id: ids[0] });
    const before = mongoose.mongo.BSON.serialize(await video());
    for (const count of [1, 4, 8]) {
        const lists = await Promise.all(Array.from({ length: count }, (_, i) => playlist("fan" + i)));
        await statuses(lists.map((p, i) => add(p, ids[0], "fan" + i)), lists.map(() => 201));
        for (const p of lists) {
            const saved = await read(p);
            assert.equal(saved.__v, 1);
            assert.deepEqual(saved.videos.map(item => item.video), [ids[0]]);
        }
    }
    assert.deepEqual(mongoose.mongo.BSON.serialize(await video()), before);
    assert.equal(await Video.collection.countDocuments({ _playlistGuard: { $exists: true } }), 0);
});

for (const late of [false, true]) {
    test("discovery and detail revalidate " + (late ? "after" : "before") + " video loading",
        () => checkVisibility(late));
}

async function checkVisibility(late) {
    const { playlist, request, ids, uid } = ctx;
    for (const detail of [false, true]) {
        for (const mode of ["private", "delete", "inactive", "missing", "unpublish", "remove"]) {
            const video = ids[(late ? 100 : 90) + Number(detail) * 2 + Number(mode === "remove")];
            const p = await playlist("owner", [video, ids[1]], { visibility: "public" });
            const fetchPage = () => request("GET", detail ? path(p) : "playlists/public");
            const owner = await User.collection.findOne({ _id: uid("owner") });
            const videoOnly = ["unpublish", "remove"].includes(mode);
            try {
                const target = late || detail ? mongoose.Query.prototype : mongoose.Aggregate.prototype;
                const matches = query => late ? query.model === Video && query.op === "find"
                    : !detail || query.model === Playlist;
                const paused = await overlap(target, "exec", fetchPage, async () => {
                    if (mode === "private") {
                        const r = await request("PATCH", path(p), "owner", { visibility: "private" });
                        assert.equal(r.status, 200);
                    }
                    if (mode === "delete") assert.equal((await drop(p)).status, 200);
                    if (mode === "inactive") await User.collection.updateOne({ _id: owner._id }, { $set: { isActive: false } });
                    if (mode === "missing") await User.collection.deleteOne({ _id: owner._id });
                    if (videoOnly) assert.equal((await lifecycle(video, mode === "remove")).status, 200);
                }, matches);
                for (const { status, data } of [paused, await fetchPage()]) {
                    assert.equal(status, detail && !videoOnly ? 404 : 200);
                    const item = detail ? data.playlist : data.playlists[0];
                    if (!videoOnly) assert.equal(item, undefined);
                    else {
                        assert.equal(item.videoCount, 1);
                        if (detail) assert.equal(item.videos[0]._id, String(ids[1]));
                        else assert.equal(item.thumbnail, ctx.videos[1].thumbnail);
                    }
                }
            } finally {
                if (mode === "inactive" || mode === "missing") {
                    await User.collection.replaceOne({ _id: owner._id }, owner, { upsert: true });
                }
                await Playlist.collection.deleteOne({ _id: p._id });
            }
        }
    }
}

test("admin lifecycle removes matching references and defeats an in-flight addition", async () => {
    const { playlist, ids, read, add } = ctx;
    for (const deletion of [true, false]) {
        const video = ids[deletion ? 104 : 105];
        const lists = await Promise.all(Array.from({ length: 10 },
            () => playlist("owner", [ids[0], video, ids[1]])));
        const fresh = await playlist();
        const pending = await overlap(Video.collection, "findOne", () => add(fresh, video),
            async () => assert.equal((await lifecycle(video, deletion)).status, 200));
        assert.equal(pending.status, 404);
        assert.deepEqual(await read(fresh), fresh);
        for (const p of lists) {
            const saved = await read(p);
            assert.equal(saved.__v, 1);
            assert.ok(saved.updatedAt > p.updatedAt);
            assert.deepEqual(saved.videos, [p.videos[0], p.videos[2]]);
        }
        assert.equal(await Playlist.collection.countDocuments({ "videos.video": video }), 0);
        // Reverse the ordering. Start the lifecycle request while the video is locked.
        const locked = ids[deletion ? 107 : 108];
        let cleanup;
        const added = await overlap(Video.collection, "updateOne", () => add(fresh, locked),
            async () => { cleanup = lifecycle(locked, deletion); });
        assert.equal(added.status, 201);
        assert.equal((await cleanup).status, 200);
        const cleaned = await read(fresh);
        assert.equal(cleaned.__v, 2);
        assert.deepEqual(cleaned.videos, []);
    }
});

test("injected post-write failures roll back all seven collections", async () => {
    const { playlist, ids, snapshot, add } = ctx;
    const video = ids[106];
    const p = await playlist("owner", [video]);
    await mongoose.model("WatchHistory").collection.insertOne({
        user: p.user, video, watchCount: 1, lastWatchedAt: new Date(),
    });
    for (const [collection, method, action] of [
        [Video.collection, "updateOne", () => add(p, ids[88])],
        [Playlist.collection, "updateMany", () => lifecycle(video, false)],
        [Playlist.collection, "updateMany", () => lifecycle(video, true)],
        [mongoose.model("WatchHistory").collection, "deleteMany", () => lifecycle(video, true)],
    ]) {
        const before = await snapshot();
        const original = collection[method];
        let injected = false;
        collection[method] = async function (...args) {
            await original.apply(this, args);
            injected = true;
            throw new Error("Intentional rollback");
        };
        try {
            assert.equal((await action()).status, 500);
            assert.ok(injected);
        } finally {
            collection[method] = original;
        }
        assert.deepEqual(await snapshot(), before);
    }
});
