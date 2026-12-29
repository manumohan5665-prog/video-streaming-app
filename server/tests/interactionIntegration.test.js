const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");
const bcrypt = require("bcryptjs");
const mongoose = require("mongoose");
const { assertPublic } = require("./helpers/videoFixtures");
const { interactionSuite, actions, collections, models, video, me } = require("./helpers/interactionSuite");
const { ctx, api, unchanged, rows, raw, state } = interactionSuite();
const history = me("history");
const remove = (id, i) => i === 3 ? history + "/" + id : video(id, actions[i]);
const empty = {
    isLiked: false, isFavorite: false, isWatchLater: false,
    hasWatched: false, watchCount: 0, lastWatchedAt: null,
};

test("all 14 operations reject missing, invalid, expired, stale, inactive and missing accounts", async () => {
    const id = ctx.ids[0];
    await mongoose.model("User").collection.deleteOne({ _id: ctx.uid("fan7") });
    const routes = [
        ...actions.map(key => ["POST", video(id, key)]),
        ...actions.map((_, i) => ["DELETE", remove(id, i)]),
        ["DELETE", history], ["GET", video(id)], ...collections.map(key => ["GET", me(key)]),
    ];
    assert.equal(routes.length, 14);
    await unchanged(async () => {
        for (const [method, path] of routes) {
            for (const actor of [undefined, "invalid", "expired", "stale", "inactive", "fan7"]) {
                await api(method, path, actor, actor === "inactive" ? 403 : 401);
            }
        }
    });
});

test("real password and email changes invalidate interaction reads and writes", async () => {
    for (const [actor, route] of [["fan5", "profile"], ["fan6", "change-password"]]) {
        const currentPassword = randomBytes(16).toString("hex");
        const password = await bcrypt.hash(currentPassword, 10);
        await mongoose.model("User").collection.updateOne({ _id: ctx.uid(actor) }, { $set: { password } });
        await api("GET", history, actor, 200);
        const change = route === "profile" ? { email: "changed@example.invalid" } :
            { newPassword: randomBytes(16).toString("hex") };
        await api("PUT", "auth/" + route, actor, 200, { currentPassword, ...change });
        await unchanged(async () => {
            await api("GET", video(ctx.ids[0]), actor, 401);
            await api("POST", video(ctx.ids[0], "like"), actor, 401);
            await api("DELETE", history, actor, 401);
        });
    }
});

test("unique indexes, status transitions, duplicate writes and owner-only removals", async () => {
    const id = ctx.ids[0];
    const expected = { ...empty };
    const flags = ["isLiked", "isFavorite", "isWatchLater", "hasWatched"];
    assert.deepEqual(await state(id, "owner"), empty);
    for (const [i, action] of actions.entries()) {
        const indexes = await mongoose.model(models[i]).collection.indexes();
        assert.ok(indexes.some(index => index.unique && JSON.stringify(index.key) === '{"user":1,"video":1}'));
        const path = video(id, action);
        const start = Date.now();
        const first = await api("POST", path, "owner", i === 3 ? 200 : 201);
        const second = await api("POST", path, "owner", 200);
        for (const response of [first, second]) {
            if (i === 0) {
                assert.equal(response.liked, true);
                assert.equal(response.likes, 1);
            } else if (i < 3) {
                assert.equal(response[flags[i]], true);
            }
        }
        expected[flags[i]] = true;
        if (i === 3) {
            assert.equal(first.history.watchCount, 1);
            assert.equal(second.history.watchCount, 2);
            const a = Date.parse(first.history.lastWatchedAt);
            const b = Date.parse(second.history.lastWatchedAt);
            assert.ok(start <= a && a <= b && b <= Date.now());
            expected.watchCount = 2;
            expected.lastWatchedAt = second.history.lastWatchedAt;
        }
        assert.equal((await rows(i, id)).length, 1);
        assert.deepEqual(await state(id, "owner"), expected);
        assert.deepEqual(await state(id, "other"), empty);
    }
    assert.equal((await raw(id)).likes, 1);
    assert.equal((await raw(id)).views, 0);
    await unchanged(async () => {
        for (const actor of ["other", "admin"]) {
            for (const [i, key] of collections.entries()) {
                await api("DELETE", remove(id, i), actor, 200);
                const list = await api("GET", me(key) + "?user=" + ctx.uid("owner"), actor, 200);
                assert.deepEqual(list.videos, []);
                assert.equal(list.pagination.totalVideos, 0);
            }
            assert.equal((await api("DELETE", history, actor, 200)).deletedCount, 0);
        }
        const reads = await Promise.all(Array.from({ length: 5 }, () => state(id, "owner")));
        for (const value of reads) assert.deepEqual(value, expected);
    });
    for (const i of actions.keys()) {
        if (i === 3) {
            expected.watchCount = 0;
            expected.lastWatchedAt = null;
        }
        expected[flags[i]] = false;
        const drop = async first => {
            const response = await api("DELETE", remove(id, i), "owner", 200);
            if (i === 0) {
                assert.equal(response.liked, false);
                assert.equal(response.likes, 0);
            } else if (i === 3) {
                assert.equal(response.removed, first);
            } else {
                assert.equal(response[flags[i]], false);
            }
        };
        await drop(true);
        await unchanged(() => drop(false));
        assert.deepEqual(await state(id, "owner"), expected);
        assert.equal((await rows(i, id)).length, 0);
    }
    assert.equal((await raw(id)).likes, 0);
});

test("collections filter before counting, paginate tied dates and expose only public video fields", async () => {
    const actor = "fan1";
    const malformed = ctx.id();
    await mongoose.model("Video").collection.insertOne({ _id: malformed, isPublished: [true], title: "Hidden" });
    const missingFlag = ctx.id();
    const nullFlag = ctx.id();
    await mongoose.model("Video").collection.insertMany([
        { _id: missingFlag, title: "Missing flag" },
        { _id: nullFlag, title: "Null flag", isPublished: null },
    ]);
    const ids = [...ctx.ids.slice(1, 4), ctx.ids[109], malformed, ctx.id(), missingFlag, nullFlag];
    const stamp = new Date("2025-02-01");
    for (const [i, key] of collections.entries()) {
        const docs = ids.map(video => ({
            _id: ctx.id(), user: ctx.uid(actor), video, createdAt: stamp,
            ...(i === 3 ? { lastWatchedAt: stamp, watchCount: 1 } : {}),
        }));
        await mongoose.model(models[i]).collection.insertMany(docs);
        if (!i) await mongoose.model("Video").collection.updateMany({ _id: { $in: ids } }, { $inc: { likes: 1 } });
        await unchanged(async () => {
            for (const [page, expected] of [[1, [2, 1]], [2, [0]], [3, []]]) {
                const result = await api("GET", me(key) + "?limit=2&page=" + page, actor, 200);
                assert.deepEqual(result.pagination, { currentPage: page, limit: 2, totalVideos: 3,
                    totalPages: 2, hasNextPage: page === 1, hasPrevPage: page > 1 });
                assert.equal(result.count, expected.length);
                assert.deepEqual(result.videos.map(row => row.video._id), expected.map(n => String(ids[n])));
                for (const row of result.videos) {
                    assertPublic(row.video);
                    assert.deepEqual(Object.keys(row).sort(), [
                        ["likedAt", "video"], ["favoritedAt", "video"], ["savedAt", "video"],
                        ["lastWatchedAt", "video", "watchCount"],
                    ][i]);
                }
            }
        });
    }
    await unchanged(async () => {
        for (const id of ids.slice(3)) {
            for (const action of actions) await api("POST", video(id, action), actor, 404);
            await api("GET", video(id), actor, 404);
            await api("DELETE", video(id, "like"), actor, 404);
        }
    });
    for (const id of ids.slice(3)) {
        for (const i of [1, 2, 3]) {
            assert.equal((await rows(i, id, actor)).length, 1);
            await api("DELETE", remove(id, i), actor, 200);
            assert.equal((await rows(i, id, actor)).length, 0);
        }
    }
    await api("POST", video(ids[0], "history"), actor, 200);
    const recent = await api("GET", history, actor, 200);
    assert.equal(recent.videos[0].video._id, String(ids[0]));
    assert.equal(recent.videos[0].watchCount, 2);
});

test("clear history removes only the caller's records including unavailable videos", async () => {
    const path = video(ctx.ids[6], "history");
    await api("POST", path, "other", 200);
    const before = await rows(3, ctx.ids[6], "other");
    for (const id of ctx.ids.slice(7, 9)) await api("POST", video(id, "history"), "fan2", 200);
    await api("PUT", "videos/" + ctx.ids[7], "admin", 200, { isPublished: false });
    assert.equal((await api("GET", history, "fan2", 200)).count, 1);
    assert.equal((await api("DELETE", history, "fan2", 200)).deletedCount, 2);
    assert.equal((await api("DELETE", history, "fan2", 200)).deletedCount, 0);
    assert.deepEqual(await rows(3, ctx.ids[6], "other"), before);
});

test("invalid IDs, duplicate parameters and unsupported payloads cannot modify records", async () => {
    await unchanged(async () => {
        for (const key of collections) {
            for (const query of ["page=0", "limit=51", "limit=1&limit=2", "page=1&page=2"]) {
                await api("GET", me(key) + "?" + query, "control", 400);
            }
        }
        await api("GET", video("bad"), "control", 400);
        for (const [i, action] of actions.entries()) {
            await api("POST", video("bad", action), "control", 400);
            await api("DELETE", remove("bad", i), "control", 400);
            await api("POST", video(ctx.ids[0], action), "control", 400, { user: ctx.uid("owner") });
            await api("DELETE", remove(ctx.ids[0], i), "control", 400, { video: ctx.ids[1] });
        }
        for (const body of ["{", [], { user: ctx.uid("owner") }]) await api("DELETE", history, "control", 400, body);
    });
});

test("read and mutation quotas are shared across routes and isolated by account", async () => {
    await unchanged(async () => {
        const path = video(ctx.ids[0]);
        for (let i = 0; i < 120; i++) await api("GET", path, "quota", 200);
        await api("GET", history, "quota", 429);
        for (let i = 0; i < 60; i++) await api("DELETE", video(ctx.ids[0], "favorite"), "quota", 200);
        await api("DELETE", history, "quota", 429);
        await api("GET", history, "fan3", 200);
        await api("DELETE", history, "fan3", 200);
    });
});
