const { test } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const { interactionSuite, actions, models, video, me } = require("./helpers/interactionSuite");
const { ctx, api, rows, raw, state, unchanged } = interactionSuite();
const Video = require("../models/Video");
const history = me("history");

// Pause after the first video read or just before the final status check.
// Restore immediately so the competing operation and transaction retries run normally.
async function overlap(start, change, beforeFinalRead = false) {
    const read = Video.collection.findOne;
    let reads = 0;
    const reached = Promise.withResolvers();
    const release = Promise.withResolvers();
    Video.collection.findOne = async function (...args) {
        if (beforeFinalRead && ++reads === 1) return read.apply(this, args);
        Video.collection.findOne = read;
        const result = beforeFinalRead ? undefined : await read.apply(this, args);
        reached.resolve();
        await release.promise;
        return beforeFinalRead ? read.apply(this, args) : result;
    };
    const pending = start();
    try {
        await Promise.race([reached.promise, pending.then(() => assert.fail("Missed publication read"))]);
        await change();
    } finally {
        Video.collection.findOne = read;
        release.resolve();
        await pending;
    }
    return pending;
}

async function verifyVideo(id, original) {
    const likes = (await rows(0, id)).length;
    assert.deepEqual(await raw(id), { ...original, likes });
    assert.equal(await Video.collection.countDocuments({ _playlistGuard: { $exists: true } }), 0);
}

test("duplicate adds and removals preserve unique relationships and independent counters", async () => {
    const id = ctx.ids[0];
    await api("POST", video(id, "view"), "owner", 200);
    assert.deepEqual(await rows(3, id), []);
    const before = await raw(id);
    assert.equal(before.views, 1);
    await api("POST", video(id, "like"), "other", 201);
    for (const [i, action] of actions.entries()) {
        const path = video(id, action);
        const burst = (method, url) => Promise.all(Array.from({ length: 5 }, () => ctx.request(method, url, "owner")));
        const added = await burst("POST", path);
        assert.equal(added.filter(r => r.status === 201).length, i === 3 ? 0 : 1);
        for (const response of added) {
            assert.ok((i === 0 ? [200, 201, 409] : i === 3 ? [200] : [200, 201]).includes(response.status));
        }
        const records = await rows(i, id, "owner");
        assert.equal(records.length, 1);
        if (i === 3) {
            assert.equal(records[0].watchCount, 5);
            assert.deepEqual(added.map(r => r.data.history.watchCount).sort(), [1, 2, 3, 4, 5]);
            assert.equal(records[0].lastWatchedAt.getTime(),
                Math.max(...added.map(r => Date.parse(r.data.history.lastWatchedAt))));
        }
        await verifyVideo(id, before);
        const removed = await burst("DELETE", i === 3 ? history + "/" + id : path);
        assert.ok(removed.every(r => r.status === 200));
        assert.equal((await rows(i, id, "owner")).length, 0);
        await verifyVideo(id, before);
    }
    assert.equal((await raw(id)).likes, 1);
    assert.equal((await state(id, "other")).isLiked, true);
});

test("overlapping add and removal preserve serial outcomes and unrelated users", async () => {
    for (const [i, action] of actions.entries()) {
        const id = ctx.ids[i + 1];
        const before = await raw(id);
        const path = video(id, action);
        const target = i === 3 ? history + "/" + id : path;
        for (const actor of ["other", "fan0"]) await api("POST", path, actor, i === 3 ? 200 : 201);
        const unrelated = await rows(i, id, "other");
        // A like already present in the snapshot can return a duplicate response.
        const pending = await overlap(() => ctx.request("POST", path, "fan0"),
            () => api("DELETE", target, "fan0", 200));
        assert.ok([200, 201].includes(pending.status));
        const saved = await rows(i, id, "fan0");
        assert.equal(saved.length, i === 3 || pending.status === 201 ? 1 : 0);
        if (i === 3) assert.equal(saved[0].watchCount, 1);
        assert.deepEqual(await rows(i, id, "other"), unrelated);
        await verifyVideo(id, before);
    }
    // Force unlike to retry after its snapshot loses to a competing counter change.
    const id = ctx.ids[5];
    const before = await raw(id);
    const path = video(id, "like");
    await api("POST", path, "fan1", 201);
    await overlap(() => api("DELETE", path, "fan1", 200), () => api("POST", path, "other", 201));
    assert.equal((await rows(0, id, "fan1")).length, 0);
    assert.equal((await rows(0, id, "other")).length, 1);
    await verifyVideo(id, before);
});

test("clear overlapping history recording yields one fresh watch and preserves other accounts", async () => {
    const id = ctx.ids[6];
    const path = video(id, "history");
    for (const actor of ["fan2", "other"]) await api("POST", path, actor, 200);
    const prior = await rows(3, id, "other");
    const result = await overlap(() => api("POST", path, "fan2", 200), async () => {
        assert.equal((await api("DELETE", history, "fan2", 200)).deletedCount, 1);
    });
    assert.equal(result.history.watchCount, 1);
    assert.equal((await rows(3, id, "fan2")).length, 1);
    assert.deepEqual(await rows(3, id, "other"), prior);
});

test("unpublish defeats delayed writes and retains existing relationships until deletion", async () => {
    for (const [i, action] of actions.entries()) {
        const id = ctx.ids[10 + i];
        const path = video(id, action);
        await api("POST", path, "other", i === 3 ? 200 : 201);
        const prior = await rows(i, id);
        const playlist = await ctx.playlist("other", [id]);
        await overlap(() => api("POST", path, "fan3", 404),
            () => api("PUT", "videos/" + id, "admin", 200, { isPublished: false }));
        assert.deepEqual(await rows(i, id), prior);
        assert.deepEqual((await ctx.read(playlist)).videos, []);
        await api("GET", video(id), "other", 404);
        // A request whose first read saw a draft must still reject that snapshot.
        await overlap(() => api("POST", path, "fan3", 404),
            () => api("PUT", "videos/" + id, "admin", 200, { isPublished: true }));
        assert.deepEqual(await rows(i, id), prior);
        const title = "Edited during interaction " + i;
        await overlap(() => api("POST", path, "fan3", i === 3 ? 200 : 201),
            () => api("PUT", "videos/" + id, "admin", 200, { title }));
        assert.equal((await raw(id)).title, title);
        assert.equal((await rows(i, id)).length, 2);
        if (i === 0) assert.equal((await raw(id)).likes, 2);
        await api("DELETE", "videos/" + id, "admin", 200);
        assert.deepEqual(await rows(i, id), []);
    }
});

test("status rejects deletion and unpublishing after the first publication read", async t => {
    for (const [index, method] of ["DELETE", "PUT", "DELETE", "PUT"].entries()) {
        const id = ctx.ids[15 + index];
        await api("POST", video(id, "history"), "fan3", 200);
        const result = await overlap(() => api("GET", video(id), "fan3", 404),
            () => api(method, "videos/" + id, "admin", 200,
                method === "PUT" ? { isPublished: false } : undefined), index >= 2);
        assert.equal(result.message, "Video not found");
        assert.equal((await rows(3, id)).length, method === "PUT" ? 1 : 0);
        const reads = models.map(name => t.mock.method(mongoose.model(name).collection, "findOne"));
        try {
            await unchanged(() => api("GET", video(id), "fan3", 404));
            for (const read of reads) assert.equal(read.mock.callCount(), 0);
        } finally {
            for (const read of reads) read.mock.restore();
        }
    }
});

test("post-write faults and an inconsistent zero counter roll back all seven collections", async t => {
    const id = ctx.ids[20];
    for (const [i, action] of actions.entries()) {
        const collection = mongoose.model(models[i]).collection;
        const method = i === 3 ? "findOneAndUpdate" : "insertOne";
        const original = collection[method];
        let injected = false;
        const fault = t.mock.method(collection, method, async function (...args) {
            await original.apply(this, args);
            injected = true;
            throw new Error("Intentional interaction rollback");
        });
        try {
            await unchanged(() => api("POST", video(id, action), "fan4", 500));
            assert.ok(injected);
        } finally {
            fault.mock.restore();
        }
    }
    await mongoose.model("Like").collection.insertOne({ user: ctx.uid("fan4"), video: id });
    await unchanged(() => api("DELETE", video(id, "like"), "fan4", 500));
    assert.equal((await raw(id)).likes, 0);
    assert.equal(await Video.collection.countDocuments({ _playlistGuard: { $exists: true } }), 0);
});
