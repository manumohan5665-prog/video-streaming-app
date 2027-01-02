const { test } = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const { spawnSync } = require("node:child_process");
const { join } = require("node:path");
const mongoose = require("mongoose");
const Video = require("../models/Video");
const api = require("../controllers/videoController");
const { app } = require("../server");
const router = require("../routes/videoRoutes");
const protect = require("../middleware/authMiddleware");
const { videoViewLimiter } = require("../middleware/rateLimiter");
const { validVideo, protectedFields, invalidValues } = require("./helpers/videoFixtures");

const id = new mongoose.Types.ObjectId();
const user = { _id: new mongoose.Types.ObjectId(), role: "admin", isActive: true, tokenVersion: 0 };
const call = async (handler, overrides = {}) => {
    const res = {
        status(code) { this.code = code; return this; },
        json(body) { this.body = body; return this; },
    };
    await handler({ params: { id: String(id) }, user, query: {}, ...overrides }, res);
    assert.equal(res.body.success, res.code < 400);
    return res;
};

test("static feeds precede IDs, views are limited and admin writes require an admin", () => {
    const routes = router.stack.filter(layer => layer.route).map(layer => layer.route);
    assert.equal(routes.length, 16);
    const handlers = route => route.stack.map(layer => layer.handle);
    assert.deepEqual(routes.slice(0, 5).map(r => r.path), ["/", "/trending", "/featured", "/:id", "/:id/view"]);
    for (const route of routes.slice(0, 5)) assert.ok(!handlers(route).includes(protect));
    assert.ok(handlers(routes[4]).includes(videoViewLimiter));
    for (const route of routes.slice(5)) assert.ok(handlers(route).includes(protect));
    const admin = routes.filter(r => handlers(r).some(fn =>
        [api.createVideo, api.updateVideo, api.deleteVideo].includes(fn)));
    assert.equal(admin.length, 3);
    for (const route of admin) {
        const chain = handlers(route);
        const authorize = chain[chain.indexOf(protect) + 1];
        let status;
        const res = { status(code) { status = code; return this; }, json() {} };
        authorize({ user: { role: "user" } }, res, assert.fail);
        assert.equal(status, 403);
        authorize({ user }, res, () => { status = 200; });
        assert.equal(status, 200);
    }
});

test("creation requires all metadata and initializes server-owned fields", async t => {
    const insert = t.mock.method(Video.collection, "insertOne", async doc => ({ insertedId: doc._id }));
    for (const key of Object.keys(validVideo)) {
        const body = { ...validVideo };
        delete body[key];
        assert.equal((await call(api.createVideo, { body })).code, 400, key);
    }
    assert.equal(insert.mock.callCount(), 0);
    const result = await call(api.createVideo, { body: validVideo });
    assert.equal(result.code, 201);
    const [stored] = insert.mock.calls[0].arguments;
    assert.ok(stored.addedBy.equals(user._id));
    assert.equal(stored.views, 0);
    assert.equal(stored.likes, 0);
    assert.equal(stored.isPublished, false);
});

test("mixed admin payloads cannot silently apply edits alongside protected or unknown fields", async t => {
    const create = t.mock.method(Video, "create", async body => body);
    const update = t.mock.method(Video, "findByIdAndUpdate", () => ({ select: async () => ({}) }));
    for (const field of protectedFields) {
        const body = { ...validVideo, [field]: 1 };
        assert.equal((await call(api.createVideo, { body })).code, 400, field);
        assert.equal((await call(api.updateVideo, { body })).code, 400, field);
    }
    assert.equal(create.mock.callCount() + update.mock.callCount(), 0);
});

test("schema and controller validation reject invalid metadata before driver writes", async t => {
    const insert = t.mock.method(Video.collection, "insertOne", assert.fail);
    const update = t.mock.method(Video.collection, "findOneAndUpdate", assert.fail);
    for (const invalid of invalidValues) {
        const create = await call(api.createVideo, { body: { ...validVideo, ...invalid } });
        const edit = await call(api.updateVideo, { body: invalid });
        assert.equal(create.code, 400, Object.keys(invalid)[0]);
        assert.equal(edit.code, 400, Object.keys(invalid)[0]);
    }
    assert.equal(insert.mock.callCount() + update.mock.callCount(), 0);
});

test("all public reads explicitly select safe fields and require a scalar publication flag", async t => {
    const check = options => {
        assert.equal(options.projection.title, 1);
        assert.equal(options.projection.videoUrl, 1);
        for (const field of ["addedBy", "__v", "internal", "_playlistGuard"]) {
            assert.ok(!options.projection[field]);
        }
    };
    const list = t.mock.method(Video.collection, "find", () => ({ toArray: async () => [] }));
    const detail = t.mock.method(Video.collection, "findOne", async () => null);
    const count = t.mock.method(Video.collection, "countDocuments", async () => 0);
    for (const handler of [api.getAllVideos, api.getTrendingVideos, api.getFeaturedVideos]) {
        const res = await call(handler);
        assert.equal(res.code, 200);
        assert.equal(res.body.pagination.totalPages, 0);
    }
    assert.equal((await call(api.getVideoById)).code, 404);
    for (const invocation of [...list.mock.calls, ...detail.mock.calls]) {
        const [filter, options] = invocation.arguments;
        check(options);
        assert.equal(filter.isPublished, true);
        assert.deepEqual(filter.$expr.$eq, ["$isPublished", true]);
    }
    assert.deepEqual(count.mock.calls.map(c => c.arguments[0]), list.mock.calls.map(c => c.arguments[0]));
});

test("video publication index follows the complete recency order without requiring a category", () => {
    const index = Video.schema.indexes().find(([keys]) =>
        Object.keys(keys).join(",") === "isPublished,createdAt,_id");
    assert.ok(index);
    assert.deepEqual(index[0], { isPublished: 1, createdAt: -1, _id: -1 });
    assert.ok(!index[1].unique && !index[1].sparse && !index[1].partialFilterExpression);
});

test("search is literal, category normalized and stable sort and pagination reach the driver", async t => {
    const list = t.mock.method(Video.collection, "find", () => ({ toArray: async () => [] }));
    t.mock.method(Video.collection, "countDocuments", async () => 7);
    for (const [sort, expected] of Object.entries({
        latest: { createdAt: -1, _id: -1 }, oldest: { createdAt: 1, _id: 1 },
        popular: { views: -1, createdAt: -1, _id: -1 },
    })) {
        const query = { sort, category: " travel ", search: " .* ", page: "2", limit: "3", isPublished: "false" };
        const res = await call(api.getAllVideos, { query });
        assert.equal(res.code, 200);
        const [filter, options] = list.mock.calls.at(-1).arguments;
        assert.equal(filter.category, "Travel");
        assert.equal(filter.isPublished, true);
        assert.deepEqual(filter.$or, ["title", "description", "creator"].map(key => ({
            [key]: { $regex: "\\.\\*", $options: "i" },
        })));
        assert.deepEqual(options.sort, expected);
        assert.equal(options.skip, 3);
        assert.equal(options.limit, 3);
        assert.equal(res.body.pagination.totalPages, 3);
    }
});

test("invalid queries and IDs fail without database access", async () => {
    for (const query of [{ sort: "bad" }, { category: "bad" }, { search: "x".repeat(101) },
        { sort: ["latest"] }, { category: [] }, { search: [] }]) {
        assert.equal((await call(api.getAllVideos, { query })).code, 400);
    }
    for (const handler of [api.getAllVideos, api.getTrendingVideos, api.getFeaturedVideos]) {
        for (const query of [{ page: "0" }, { page: "10001" }, { limit: "51" }, { limit: ["2", "3"] }]) {
            assert.equal((await call(handler, { query })).code, 400);
        }
    }
    for (const handler of [api.getVideoById, api.incrementVideoView, api.updateVideo, api.deleteVideo]) {
        assert.equal((await call(handler, { params: { id: "bad" } })).code, 400);
    }
});

test("view update increments one published counter without touching timestamps", async t => {
    const update = t.mock.method(Video.collection, "findOneAndUpdate", async () => null);
    assert.equal((await call(api.incrementVideoView)).code, 404);
    const [filter, change, options] = update.mock.calls[0].arguments;
    assert.deepEqual(filter.$expr.$eq, ["$isPublished", true]);
    assert.equal(filter.isPublished, true);
    assert.deepEqual(change, { $inc: { views: 1 } });
    assert.deepEqual(options.projection, { _id: 1, title: 1, views: 1 });
});

test("admin responses and JSON parser failures are private and structured", async t => {
    const server = app.listen(0, "127.0.0.1");
    t.after(() => new Promise(done => server.close(done)));
    await once(server, "listening");
    for (const [body, status] of [["{}", 401], ["{", 400], ["x".repeat(103000), 413]]) {
        const res = await fetch("http://127.0.0.1:" + server.address().port + "/api/videos", {
            method: "POST", headers: { "Content-Type": "application/json" }, body,
        });
        assert.equal(res.status, status);
        assert.equal(res.headers.get("cache-control"), "private, no-store");
        assert.deepEqual(Object.keys(await res.json()).sort(), ["message", "success"]);
    }
});

test("private video reads enforce current roles, query bounds and projection over HTTP", async t => {
    const previous = process.env.JWT_SECRET;
    process.env.JWT_SECRET = require("node:crypto").randomBytes(48).toString("hex");
    t.after(() => {
        if (previous === undefined) delete process.env.JWT_SECRET;
        else process.env.JWT_SECRET = previous;
    });
    const token = require("jsonwebtoken").sign({
        id: String(user._id), tokenVersion: 0, role: "admin",
    }, process.env.JWT_SECRET, { expiresIn: "1m" });
    const account = { ...user };
    t.mock.method(require("../models/User"), "findById", () => ({ select: async () => account }));
    const aggregate = t.mock.method(Video, "aggregate", async () => [{ videos: [], totals: [] }]);
    const find = t.mock.method(Video.collection, "findOne", async () => null);
    const server = app.listen(0, "127.0.0.1");
    t.after(() => new Promise(done => server.close(done)));
    await once(server, "listening");
    async function read(suffix, status, guest = false) {
        const res = await fetch("http://127.0.0.1:" + server.address().port + "/api/admin/videos" + suffix, {
            headers: guest ? {} : { Authorization: "Bearer " + token },
        });
        assert.equal(res.status, status, suffix);
        assert.equal(res.headers.get("cache-control"), "private, no-store");
        return res.json();
    }
    for (const suffix of ["", "/" + id]) await read(suffix, 401, true);
    for (const suffix of ["?limit=51", "?page=0", "?page=10001", "?limit=1&limit=2",
        "?status=hidden", "?status=draft&status=all", "?role=admin", "/bad", "/" + id + "?x=1"]) {
        await read(suffix, 400);
    }
    assert.equal((await read("?status=draft&page=3&limit=50", 200)).pagination.totalPages, 0);
    await read("/" + id, 404);
    account.role = "user";
    for (const suffix of ["", "/" + id]) await read(suffix, 403);
    assert.equal(aggregate.mock.callCount(), 1);
    assert.equal(find.mock.callCount(), 1);
    const [match, sort, facet] = aggregate.mock.calls[0].arguments[0];
    assert.equal(match.$match.isPublished, false);
    assert.deepEqual(sort.$sort, { createdAt: -1, _id: -1 });
    const projection = find.mock.calls[0].arguments[1].projection;
    assert.equal(projection.addedBy, undefined);
    assert.equal(projection.isPublished, 1);
    assert.deepEqual(facet.$facet.videos, [{ $skip: 100 }, { $limit: 50 }, { $project: projection }]);
});

test("connected video suite refuses unconfigured and externally supplied targets", () => {
    for (const env of [{}, { NODE_ENV: "test", VIDTUBE_PLAYLIST_TEST: "local-replica", MONGO_URI: "synthetic" }]) {
        const result = spawnSync(process.execPath, [join(__dirname, "videoIntegration.test.js")], {
            env: { SystemRoot: process.env.SystemRoot || "", ...env }, encoding: "utf8",
            windowsHide: true, timeout: 10000,
        });
        assert.equal(result.status, 1);
        assert.match(result.stderr, /explicit isolated local mode/);
        assert.doesNotMatch(result.stdout, /Temporary playlist data/);
    }
});
