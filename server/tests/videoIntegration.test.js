const { test } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const Video = require("../models/Video");
const { localSuite } = require("./helpers/playlistTestSetup");
const fixtures = require("./helpers/playlistFixtures");
const { validVideo, invalidValues, protectedFields, assertPublic } = require("./helpers/videoFixtures");

const ctx = localSuite({ application: true, setup: seedVideos });
const root = "videos";
const path = id => root + "/" + id;
const raw = _id => Video.collection.findOne({ _id });
const interactionModels = ["Like", "Favorite", "WatchLater", "WatchHistory"];

async function seedVideos(ctx) {
    assert.match(ctx.base, /^http:\/\/127\.0\.0\.1:\d+$/);
    Object.assign(ctx, await fixtures(ctx.base));
    await mongoose.model("User").collection.updateOne({ _id: ctx.uid("inactive") }, { $set: { role: "admin" } });
    // Keep the helper's tied timestamps. Only these rows have the Travel category.
    for (const i of [0, 1, 2, 109]) {
        await Video.collection.updateOne({ _id: ctx.ids[i] }, { $set: {
            ...validVideo, title: i === 0 ? "Literal .*" : "Journey " + i,
            description: i === 1 ? "Painted cliffs" : "Trail",
            creator: i === 2 ? "Island club" : "Guide",
            featured: true, trending: true, views: i === 1 ? 5 : 10,
        } });
    }
    ctx.malformed = ctx.id();
    await Video.collection.insertOne({
        ...validVideo, _id: ctx.malformed, isPublished: [true], featured: true, trending: true,
    });
}

async function expect(method, url, status, actor, body) {
    const result = await ctx.request(method, url, actor, body);
    assert.equal(result.status, status, method + " " + url);
    if (status >= 400) assert.equal(typeof result.data.message, "string");
    return result.data;
}

// Pause one driver call, restore it for the competing request, then release.
async function race(method, start, compete, afterRead = false) {
    const collection = Video.collection;
    const original = collection[method];
    const paused = Promise.withResolvers();
    const release = Promise.withResolvers();
    collection[method] = async function (...args) {
        collection[method] = original;
        const result = afterRead && await original.apply(this, args);
        paused.resolve();
        await release.promise;
        return afterRead ? result : original.apply(this, args);
    };
    const pending = start();
    try {
        await Promise.race([paused.promise, pending.then(() => assert.fail("Missed video barrier"))]);
        await compete();
    } finally {
        collection[method] = original;
        release.resolve();
        await pending;
    }
    return pending;
}

async function unchanged(action) {
    const before = await ctx.snapshot();
    await action();
    assert.deepEqual(await ctx.snapshot(), before);
}

test("catalog, literal search, filters, deterministic feeds and pagination stay public and read-only", async () => {
    const { ids } = ctx;
    await unchanged(async () => {
        const all = await expect("GET", "videos?category=all&isPublished=false", 200);
        assert.equal(all.pagination.limit, 12);
        assert.equal(all.pagination.totalVideos, 109);
        assert.equal(all.count, 12);
        all.videos.forEach(assertPublic);
        const cases = [
            ["?category=travel", [2, 1, 0]],
            ["?category=Travel&sort=oldest", [0, 1, 2]],
            ["?category=Travel&sort=popular", [2, 0, 1]],
            ["/trending", [2, 0, 1]],
            ["/featured", [2, 1, 0]],
            ["?search=.*", [0]],
            ["?search=PAINTED", [1]],
            ["?search=island&category=travel", [2]],
            ["?search=island&category=Music", []],
        ];
        for (const [suffix, expected] of cases) {
            const page = await expect("GET", root + suffix, 200, "owner");
            assert.equal(page.pagination.totalVideos, expected.length);
            assert.equal(page.count, expected.length);
            assert.deepEqual(page.videos.map(v => v._id), expected.map(i => String(ids[i])));
            page.videos.forEach(assertPublic);
        }
        const second = await expect("GET", "videos/featured?page=2&limit=2", 200);
        assert.deepEqual(second.pagination, {
            currentPage: 2, limit: 2, totalVideos: 3, totalPages: 2, hasNextPage: false, hasPrevPage: true,
        });
        assert.equal(second.videos[0]._id, String(ids[0]));
        const empty = await expect("GET", "videos/trending?page=3&limit=2", 200);
        assert.deepEqual(empty.videos, []);
        assert.equal(empty.pagination.totalVideos, 3);
    });
});

test("public detail hides unpublished, malformed and missing rows even for administrators", async () => {
    await unchanged(async () => {
        for (const actor of [undefined, "owner", "admin"]) {
            const { video } = await expect("GET", path(ctx.ids[0]), 200, actor);
            assertPublic(video);
            const missing = await expect("GET", path(ctx.id()), 404, actor);
            for (const id of [ctx.ids[109], ctx.malformed]) {
                assert.deepEqual(await expect("GET", path(id), 404, actor), missing);
            }
        }
        await expect("GET", path("bad"), 400);
        for (const query of ["page=0", "limit=51", "page=1&page=2", "sort=bad", "search=a&search=b",
            "category=missing", "sort=popular&sort=latest", "search=" + "x".repeat(101)]) {
            await expect("GET", root + "?" + query, 400);
        }
    });
});

test("private catalog pages and detail expose only well-formed videos to current admins", async () => {
    const list = "admin/videos";
    const detail = list + "/" + ctx.ids[109];
    await unchanged(async () => {
        const all = await expect("GET", list, 200, "admin");
        assert.equal(all.pagination.totalVideos, 110);
        assert.equal(all.count, 12);
        const published = await expect("GET", list + "?status=published&page=2&limit=1", 200, "admin");
        assert.equal(published.pagination.totalVideos, 109);
        assertPublic(published.videos[0]);
        const drafts = await expect("GET", list + "?status=draft", 200, "admin");
        const { video } = await expect("GET", detail, 200, "admin");
        assert.equal(video._id, String(ctx.ids[109]));
        assert.equal(video.isPublished, false);
        assertPublic({ ...video, isPublished: true });
        assert.deepEqual(drafts.videos, [video]);
        assertPublic((await expect("GET", list + "/" + ctx.ids[0], 200, "admin")).video);
        await expect("GET", list + "/" + ctx.malformed, 404, "admin");
        await expect("GET", list + "/" + ctx.id(), 404, "admin");
        await expect("GET", path(ctx.ids[109]), 404, "admin");
    });
    const users = mongoose.model("User").collection;
    const changeRole = role => users.updateOne({ _id: ctx.uid("admin") }, { $set: { role } });
    await changeRole("user");
    try {
        await expect("GET", list, 403, "admin");
        await expect("GET", detail, 403, "admin");
    } finally {
        await changeRole("admin");
    }
});

test("every admin operation enforces authentication, role and private error responses", async () => {
    await unchanged(async () => {
        for (const [actor, status] of [[undefined, 401], ["invalid", 401], ["expired", 401],
            ["stale", 401], ["inactive", 403], ["owner", 403]]) {
            await expect("GET", "admin/videos", status, actor);
            await expect("GET", "admin/videos/" + ctx.ids[109], status, actor);
            await expect("POST", root, status, actor, validVideo);
            await expect("PUT", path(ctx.ids[0]), status, actor, { title: "Denied" });
            await expect("DELETE", path(ctx.ids[0]), status, actor);
        }
    });
});

test("invalid and mixed admin writes preserve the seven collection snapshots", async () => {
    await unchanged(async () => {
        for (const key of Object.keys(validVideo)) {
            const body = { ...validVideo };
            delete body[key];
            await expect("POST", root, 400, "admin", body);
        }
        for (const input of [...invalidValues, ...protectedFields.map(key => ({ [key]: 123 }))]) {
            const body = { ...validVideo, ...input };
            await expect("POST", root, 400, "admin", body);
            await expect("PUT", path(ctx.ids[0]), 400, "admin", body);
        }
        await expect("PUT", path(ctx.ids[0]), 400, "admin", {});
        for (const method of ["PUT", "DELETE"]) {
            const body = method === "PUT" ? { title: "Missing" } : undefined;
            await expect(method, path("bad"), 400, "admin", body);
            await expect(method, path(ctx.id()), 404, "admin", body);
        }
    });
});

test("draft creation, publication and concurrent disjoint admin edits preserve server fields", async () => {
    const { video } = await expect("POST", root, 201, "admin", validVideo);
    const id = ctx.id(video._id);
    const draft = await raw(id);
    assert.ok(draft.addedBy.equals(ctx.uid("admin")));
    assert.equal(draft.isPublished, false);
    assert.equal(draft.views, 0);
    assert.equal(draft.likes, 0);
    await expect("GET", path(id), 404);
    await expect("PUT", path(id), 200, "admin", { isPublished: true, uploaded: "2025-02-01" });
    await Promise.all([{ title: "Edited title" }, { description: "Edited description" }].map(body =>
        expect("PUT", path(id), 200, "admin", body)));
    const result = (await expect("GET", path(id), 200)).video;
    assertPublic(result);
    assert.equal(result.title, "Edited title");
    assert.equal(result.description, "Edited description");
    const stored = await raw(id);
    for (const key of ["addedBy", "createdAt", "views", "likes"]) assert.deepEqual(stored[key], draft[key]);
    const edit = title => expect("PUT", path(id), 200, "admin", { title });
    await race("findOneAndUpdate", () => edit("Last writer"), () => edit("First writer"));
    assert.equal((await raw(id)).title, "Last writer");
    await expect("PUT", path(id), 200, "admin", { isPublished: false });
    await expect("GET", path(id), 404);
    await expect("PUT", path(id), 200, "admin", { isPublished: true });
    await expect("GET", path(id), 200);
    await race("findOneAndUpdate", () => expect("PUT", path(id), 404, "admin", { title: "Late" }),
        () => expect("DELETE", path(id), 200, "admin"));
    assert.equal(await raw(id), null);
});

test("unpublish removes playlist slots only, deletion removes all interaction types atomically", async t => {
    const outcomes = [];
    for (const [i, action] of ["like", "favorite", "watch-later", "history"].entries()) {
        const id = ctx.ids[20 + i];
        const response = await race("findOne", () => ctx.request("POST", path(id) + "/" + action, "owner"),
            () => expect("DELETE", path(id), 200, "admin"), true);
        outcomes.push([action, response.status, await mongoose.model(interactionModels[i]).countDocuments({ video: id })]);
    }
    assert.deepEqual(outcomes, [["like", 404, 0], ["favorite", 404, 0], ["watch-later", 404, 0], ["history", 404, 0]]);
    const video = ctx.ids[8];
    const other = ctx.ids[9];
    const target = await ctx.playlist("owner", [other, video]);
    const untouched = await ctx.playlist("other", [other]);
    for (const id of [video, other]) {
        for (const action of ["like", "favorite", "watch-later", "history"]) {
            const response = await ctx.request("POST", path(id) + "/" + action, "owner");
            assert.equal(response.status, action === "history" ? 200 : 201);
            if (action !== "history") await expect("POST", path(id) + "/" + action, 200, "owner");
        }
    }
    const interactions = id => Promise.all(interactionModels.map(name =>
        mongoose.model(name).collection.findOne({ video: id })));
    const existing = await interactions(video);
    assert.ok(existing.every(Boolean));
    assert.equal((await raw(video)).likes, 1);
    const unrelated = await interactions(other);
    const preserved = await raw(other);
    await expect("PUT", path(video), 200, "admin", { isPublished: false });
    await expect("GET", path(video), 404);
    const cleaned = await ctx.read(target);
    assert.equal(cleaned.__v, 1);
    assert.ok(cleaned.updatedAt > target.updatedAt);
    assert.deepEqual(cleaned.videos, target.videos.slice(0, 1));
    assert.deepEqual(await interactions(video), existing);
    await expect("PUT", path(video), 200, "admin", { isPublished: true });
    assert.deepEqual(await ctx.read(target), cleaned);
    assert.equal((await ctx.add(target, video)).status, 201);

    // Unlike the playlist suite's failure fixture, populate all four interactions.
    const history = mongoose.model("WatchHistory").collection;
    const remove = history.deleteMany;
    let injected = false;
    const fault = t.mock.method(history, "deleteMany", async function (...args) {
        await remove.apply(this, args);
        injected = true;
        throw new Error("Intentional video deletion rollback");
    });
    await unchanged(() => expect("DELETE", path(video), 500, "admin"));
    assert.ok(injected);
    fault.mock.restore();
    const result = await expect("DELETE", path(video), 200, "admin");
    assert.deepEqual(result.deletedInteractions, { likes: 1, favorites: 1, watchLater: 1, history: 1 });
    assert.equal(await raw(video), null);
    assert.deepEqual(await interactions(video), [null, null, null, null]);
    assert.deepEqual((await ctx.read(target)).videos, target.videos.slice(0, 1));
    assert.equal((await ctx.read(target)).__v, 3);
    assert.deepEqual(await ctx.read(untouched), untouched);
    assert.deepEqual(await raw(other), preserved);
    assert.deepEqual(await interactions(other), unrelated);
});

test("published views increment atomically and enforce the actual 30 per minute quota", async () => {
    const view = id => path(id) + "/view";
    await unchanged(async () => {
        await expect("POST", view("invalid"), 400);
        for (const id of [ctx.ids[109], ctx.malformed, ctx.id()]) await expect("POST", view(id), 404);
    });
    for (const [id, method] of [[ctx.ids[24], "PUT"], [ctx.ids[25], "DELETE"]]) {
        const prior = await raw(id);
        await race("findOneAndUpdate", () => expect("POST", view(id), 404),
            () => expect(method, path(id), 200, "admin", method === "PUT" ? { isPublished: false } : undefined));
        const stored = await raw(id);
        if (method === "PUT") assert.equal(stored.views, prior.views);
        else assert.equal(stored, null);
    }
    const id = ctx.ids[7];
    const before = await raw(id);
    for (let batch = 0; batch < 2; batch++) {
        const results = await Promise.all(Array.from({ length: 12 }, () => expect("POST", view(id), 200)));
        for (const result of results) assert.deepEqual(Object.keys(result.video).sort(), ["_id", "title", "views"]);
    }
    assert.deepEqual(await raw(id), { ...before, views: before.views + 24 });
    await unchanged(() => expect("POST", view(id), 429));
    assert.equal(await Video.collection.countDocuments({ _playlistGuard: { $exists: true } }), 0);
});
