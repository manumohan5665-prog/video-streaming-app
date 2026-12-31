import { changeVideoState, adminCatalog, adminVideo, saveMetadata } from "../src/api/adminVideoService.js";
import test from "node:test";
import assert from "node:assert/strict";
import { createApiConfig } from "../src/config/api.js";
import { createApiClient } from "../src/api/client.js";
import { getVideo, listVideos, getFeaturedVideos, getTrendingVideos, recordVideoView } from "../src/api/videoService.js";
import { adaptApiVideo, adaptStaticVideo, formatUploaded, formatViews } from "../src/utils/video.js";
import local from "../src/data/videos.js";

const id = "abcdef012345678901234567";
const other = "1".repeat(24);
const stamp = "2024-02-29T23:59:59.000Z";
const row = {
    _id: id, title: "Example video", category: "Music", creator: "Example", description: "Example description",
    duration: "1:03:05", videoUrl: "https://www.youtube-nocookie.com/embed/Abc123_XyZ0",
    thumbnail: "https://example.invalid/image", isPublished: true, trending: true, featured: true,
    views: 1500000, likes: 0, uploaded: null, createdAt: stamp, updatedAt: stamp,
};
const detail = { success: true, video: row };
const pagination = { currentPage: 1, limit: 12, totalVideos: 1, totalPages: 1, hasNextPage: false, hasPrevPage: false };
const page = { success: true, count: 1, videos: [row], pagination };
const invalid = { kind: "response" };

function fixture(data, status = 200) {
    const calls = [];
    const request = createApiClient({
        getConfig: () => createApiConfig("https://fixture.invalid/api"),
        getSession: () => assert.fail("Public catalog must not access the session"),
        fetchImpl: async (url, options) => {
            calls.push({ url, ...options });
            return typeof data === "function" ? data(options) : Response.json(data, { status });
        },
    });
    return { calls, request };
}

test("all static records keep their numeric IDs and display labels without mutation", () => {
    for (const item of local) {
        const original = structuredClone(item);
        const video = adaptStaticVideo(item);
        assert.equal(video.source, "static");
        assert.equal(video.id, item.id);
        assert.equal(video.views, item.views);
        assert.equal(video.uploaded, item.uploaded);
        assert.equal(video.featured, !!item.featured);
        assert.deepEqual(item, original);
        assert.throws(() => adaptApiVideo(item), invalid);
    }
    for (const value of [row, null, { ...local[0], id: "1" }, { ...local[0], _id: id }]) {
        assert.throws(() => adaptStaticVideo(value), invalid);
    }
});

test("API IDs stay strings even when all digits and legacy IDs remain separate", () => {
    const input = Object.freeze({ ...row, _id: other, legacyId: 1, addedBy: "private", id: 2 });
    const video = adaptApiVideo(input);
    assert.equal(video.source, "api");
    assert.equal(video.id, other);
    assert.equal(video.legacyId, 1);
    assert.equal(video.views, row.views);
    assert.equal(video.likes, 0);
    assert.equal(video.uploaded, null);
    assert.equal(video.createdAt, stamp);
    assert.ok(!("addedBy" in video || "_id" in video));
    assert.ok(!("legacyId" in adaptApiVideo(row)));
});

for (const [key, values] of Object.entries({
    _id: [1, null, "g".repeat(24), id + "/view"],
    legacyId: [0, -1, "1", 1.5],
    isPublished: [false, [true], 1, undefined],
    title: ["x", " ", null],
    creator: [{ name: "Test" }, ""],
    description: [null, "   "],
    category: ["All", "unknown"],
    duration: ["1:60", "60:00:00", "1:1", 200],
    featured: [1, "true"], trending: [null, []],
    views: [-1, 0.5, "2K", Number.MAX_SAFE_INTEGER + 1],
    likes: [NaN, -2, undefined],
    uploaded: ["2025-02-29T00:00:00Z", "1 day ago", undefined],
    createdAt: ["2024-01-01", null], updatedAt: [123],
    thumbnail: ["http://example.invalid/x", "https://a@example.invalid/x", "javascript:alert(1)", "https://x/" + "a".repeat(2048)],
    videoUrl: ["https://www.youtube.com.evil.invalid/embed/Abc123_XyZ0", "https://www.youtube.com:444/embed/Abc123_XyZ0",
        "https://www.youtube.com/embed/short", "https://www.youtube.com/watch?v=Abc123_XyZ0",
        "https://user@www.youtube.com/embed/Abc123_XyZ0", "http://www.youtube.com/embed/Abc123_XyZ0"],
})) {
    test("rejects invalid " + key, () => {
        for (const value of values) assert.throws(() => adaptApiVideo({ ...row, [key]: value }), invalid);
    });
}

test("counter and UTC date formatting do not invent upload dates", () => {
    assert.equal(formatViews(0), "0");
    assert.equal(formatViews(999), "999");
    assert.equal(formatViews(856000), "856K");
    assert.equal(formatViews(row.views), "1.5M");
    assert.equal(formatViews(-1), "Unknown");
    assert.equal(adaptApiVideo({ ...row, views: Number.MAX_SAFE_INTEGER }).views, Number.MAX_SAFE_INTEGER);
    assert.equal(formatUploaded(stamp), "Feb 29, 2024");
    assert.equal(formatUploaded(null), "Upload date unavailable");
    assert.equal(formatUploaded("bad"), formatUploaded(null));
});

test("catalog encodes literal search once, normalizes filters and omits credentials", async () => {
    const { calls, request } = fixture(page);
    const result = await listVideos(request, { search: " A + B & C ", category: "music", sort: "POPULAR", page: "1" });
    assert.equal(calls[0].url, "https://fixture.invalid/api/videos?page=1&limit=12&search=A+%2B+B+%26+C&category=Music&sort=popular");
    assert.equal(calls[0].headers.has("Authorization"), false);
    assert.equal(calls[0].credentials, "omit");
    assert.equal(result.videos[0].id, id);
    assert.deepEqual(result.pagination, pagination);
});

test("feeds use the correct path, flags and paging only", async () => {
    for (const [name, load] of [["featured", getFeaturedVideos], ["trending", getTrendingVideos]]) {
        const { calls, request } = fixture({ ...page, pagination: { ...pagination, limit: 1 } });
        await load(request, { limit: 1 });
        assert.equal(calls[0].url, "https://fixture.invalid/api/videos/" + name + "?page=1&limit=1");
        await assert.rejects(load(request, { search: "ignored" }), { kind: "request" });
        await assert.rejects(load(fixture({ ...page, videos: [{ ...row, [name]: false }] }).request), invalid);
    }
});

test("invalid input never reaches Fetch", async () => {
    const { calls, request } = fixture(page);
    for (const bad of [null, [], new URLSearchParams("page=2&page=3"), { page: 10001 }, { page: "01" }, { limit: 51 }, { limit: 0 },
        { category: "Movies" }, { sort: "titleAZ" }, { search: "a".repeat(101) }, { search: [] }, { auth: "required" }]) {
        await assert.rejects(listVideos(request, bad), { kind: "request" });
    }
    for (const bad of [1, "1", "../auth", id + "/view"]) {
        await assert.rejects(getVideo(request, bad), { kind: "request" });
        await assert.rejects(recordVideoView(request, bad), { kind: "request" });
    }
    assert.equal(calls.length, 0);
});

test("a middle page preserves server order and both navigation flags", async () => {
    const meta = { currentPage: 2, limit: 2, totalVideos: 5, totalPages: 3, hasPrevPage: true, hasNextPage: true };
    const { request } = fixture({ success: true, count: 2, pagination: meta, videos: [row, { ...row, _id: other }] });
    const result = await listVideos(request, { page: 2, limit: 2, sort: "oldest" });
    assert.deepEqual(result.videos.map(video => video.id), [id, other]);
    assert.deepEqual(result.pagination, meta);
});

test("empty and out-of-range pages retain distinct navigation states", async () => {
    for (const totalVideos of [0, 1]) {
        const meta = { ...pagination, totalVideos, currentPage: 10000, limit: 50, totalPages: totalVideos, hasPrevPage: !!totalVideos };
        const { request, calls } = fixture({ ...page, count: 0, videos: [], pagination: meta });
        const result = await listVideos(request, { category: "All", page: 10000, limit: 50 });
        assert.deepEqual(result, { count: 0, videos: [], pagination: meta });
        assert.ok(!calls[0].url.includes("category"));
    }
});

test("rejects inconsistent pagination, duplicate video identities and invalid envelopes", async () => {
    for (const change of [{ currentPage: 2 }, { limit: 0 }, { totalPages: 0 }, { totalVideos: -1 },
        { hasNextPage: true }, { hasPrevPage: true }, { totalVideos: 0, totalPages: 0 }]) {
        await assert.rejects(listVideos(fixture({ ...page, pagination: { ...pagination, ...change } }).request), invalid);
    }
    for (const data of [null, { ...page, count: 2 }, { ...page, success: false }, { ...page, videos: [null] },
        { ...page, videos: [row, row], count: 2, pagination: { ...pagination, totalVideos: 2 } }]) {
        await assert.rejects(listVideos(fixture(data).request), invalid);
    }
});

test("detail verifies identity and propagates unavailable responses", async () => {
    const { request, calls } = fixture(detail);
    assert.equal((await getVideo(request, id.toUpperCase())).id, id);
    assert.ok(calls[0].url.endsWith("/videos/" + id));
    await assert.rejects(getVideo(request, other), invalid);
    await assert.rejects(getVideo(fixture({ success: false }, 404).request, id), { status: 404 });
});

test("bodyless view POST returns only a validated counter patch", async () => {
    const { request, calls } = fixture({ success: true, video: { _id: id, title: row.title, views: 42 } });
    assert.deepEqual(await recordVideoView(request, id), { id, views: 42 });
    assert.equal(calls[0].method, "POST");
    assert.ok(calls[0].url.endsWith("/videos/" + id + "/view"));
    assert.equal(calls[0].body, undefined);
    assert.ok(!calls[0].headers.has("Authorization"));
    await assert.rejects(recordVideoView(request, other), invalid);
    await assert.rejects(recordVideoView(fixture({ ...detail, video: { ...row, views: -1 } }).request, id), invalid);
});

test("a cancelled read cannot return a late response", async () => {
    const pending = Promise.withResolvers();
    const { request } = fixture(() => pending.promise);
    const controller = new AbortController();
    const read = getVideo(request, id, controller.signal);
    controller.abort();
    pending.resolve(Response.json(detail));
    await assert.rejects(read, { kind: "cancelled" });
});

test("uncertain and throttled view submissions are never retried", async () => {
    const failed = fixture(() => { throw new TypeError("offline"); });
    await assert.rejects(recordVideoView(failed.request, id), { kind: "network" });
    assert.equal(failed.calls.length, 1);
    const limited = fixture({ success: false }, 429);
    await assert.rejects(recordVideoView(limited.request, id), { status: 429 });
    assert.equal(limited.calls.length, 1);
});

const draft = { ...row, isPublished: false };
const session = new AbortController().signal;

test("private pages and detail require authentication and preserve draft identity", async () => {
    const result = await adminCatalog(async (path, options) => {
        assert.equal(path, "admin/videos");
        assert.deepEqual(options, { auth: "required", query: { page: 1, limit: 12, status: "draft" }, signal: session });
        return { ...page, videos: [draft] };
    }, { page: 1, status: "draft" }, session);
    const video = await adminVideo(async (path, options) => {
        assert.equal(path, "admin/videos/" + id);
        assert.deepEqual(options, { auth: "required", signal: session });
        return { success: true, video: draft };
    }, id, session);
    assert.deepEqual(result.videos, [video]);
    assert.equal(video.isPublished, false);
    assert.throws(() => adaptApiVideo(draft), invalid);
});

test("admin reads reject mismatched IDs, mixed result sets and invalid status", async () => {
    await assert.rejects(adminVideo(async () => detail, other), invalid);
    await assert.rejects(adminCatalog(async () => page, { page: 1, status: "draft" }), invalid);
    await assert.rejects(adminCatalog(assert.fail, { page: 0, status: "draft" }), { kind: "request" });
    await assert.rejects(adminCatalog(assert.fail, { page: 1, status: "other" }), { kind: "request" });
});

test("creation forces draft status and excludes protected fields", async () => {
    const saved = await saveMetadata(async (path, options) => {
        assert.equal(path, "videos");
        assert.equal(options.method, "POST");
        assert.equal(options.auth, "required");
        assert.equal(options.signal, session);
        assert.equal(options.body.isPublished, false);
        assert.equal(options.body.title, row.title);
        assert.deepEqual(Object.keys(options.body).sort(),
            ["category", "creator", "description", "duration", "isPublished", "thumbnail", "title", "videoUrl"]);
        return { success: true, video: { ...draft, addedBy: other } };
    }, session, null, { ...row, title: " " + row.title });
    assert.equal("addedBy" in saved, false);
});

test("edits send only changed metadata and cannot change publication", async () => {
    const original = adaptApiVideo(row);
    await saveMetadata(async (path, options) => {
        assert.equal(path, "videos/" + id);
        assert.deepEqual(options, { method: "PUT", auth: "required", body: { title: "Edited" }, signal: session });
        return { success: true, video: { ...row, title: "Edited" } };
    }, session, original, { ...draft, title: "Edited" });
    await assert.rejects(saveMetadata(assert.fail, session, original, row), { kind: "validation" });
});

test("invalid video metadata never reaches the network", async () => {
    for (const patch of [{ title: "ab" }, { description: " " }, { creator: "a".repeat(101) },
        { duration: "2:60" }, { category: "All" }, { thumbnail: "http://example.invalid" },
        { videoUrl: "https://example.invalid/embed/Abc123_XyZ0" }]) {
        await assert.rejects(saveMetadata(assert.fail, session, null, { ...row, ...patch }), { kind: "validation" });
    }
});

test("pending saves block duplicates and reject stale session responses", async () => {
    const scope = new AbortController();
    const pending = Promise.withResolvers();
    const save = saveMetadata(() => pending.promise, scope.signal, null, row);
    await assert.rejects(saveMetadata(assert.fail, scope.signal, null, row), { kind: "busy" });
    scope.abort();
    pending.resolve({ success: true, video: draft });
    await assert.rejects(save, { name: "AbortError" });
});

test("uncertain saves do not retry or report false success", async () => {
    for (const response of [detail, {}, { success: true, video: { ...draft, creator: "Other" } }, null]) {
        let calls = 0;
        await assert.rejects(saveMetadata(async () => {
            calls++;
            if (!response) throw new Error("timeout");
            return response;
        }, session, null, row));
        assert.equal(calls, 1);
    }
});

const published = adaptApiVideo(row);
const deletion = {
    success: true, video: { _id: id, title: row.title },
    deletedInteractions: { likes: 0, favorites: 1, watchLater: 0, history: 2 },
};

test("publication changes verify the current private record and only send publication status", async () => {
    for (const action of ["publish", "unpublish"]) {
        const isPublished = action === "publish";
        const calls = [];
        await changeVideoState(async (path, options) => {
            calls.push([path, options]);
            return { success: true, video: { ...row, isPublished: options.method ? isPublished : !isPublished } };
        }, session, { ...published, isPublished: !isPublished }, action);
        assert.deepEqual(calls, [
            ["admin/videos/" + id, { auth: "required", signal: session }],
            ["videos/" + id, { auth: "required", signal: session, method: "PUT", body: { isPublished } }],
        ]);
    }
});

test("deletion uses a bodyless authenticated request and verifies the receipt", async () => {
    for (const result of [deletion, { ...deletion, video: { ...deletion.video, _id: other } },
        { ...deletion, deletedInteractions: { ...deletion.deletedInteractions, likes: -1 } }, {}]) {
        let writes = 0;
        const operation = changeVideoState(async (path, options) => {
            if (!options.method) return detail;
            writes++;
            assert.equal(path, "videos/" + id);
            assert.deepEqual(options, { method: "DELETE", auth: "required", signal: session });
            return result;
        }, session, published, "delete");
        if (result === deletion) await operation;
        else await assert.rejects(operation, invalid);
        assert.equal(writes, 1);
    }
});

test("stale confirmations, invalid actions and failed private reads prevent writes", async () => {
    for (const action of ["publish", "other"]) {
        await assert.rejects(changeVideoState(assert.fail, session, published, action), { kind: "validation" });
    }
    for (const video of [draft, { ...row, title: "Another video" }, null]) {
        let calls = 0;
        await assert.rejects(changeVideoState(async () => {
            calls++;
            if (!video) throw new Error("offline");
            return { success: true, video };
        }, session, published, "delete"), { kind: video ? "stale" : "preflight" });
        assert.equal(calls, 1);
    }
});

test("failed or uncertain publication changes never retry", async () => {
    for (const status of [401, 403, 404, 409, 429, 500, null]) {
        let writes = 0;
        await assert.rejects(changeVideoState(async (_, options) => {
            if (!options.method) return detail;
            writes++;
            if (status) throw { status };
            return detail;
        }, session, published, "unpublish"), status ? { status } : invalid);
        assert.equal(writes, 1);
    }
});

test("lifecycle changes share the metadata lock and stop on session switch", async () => {
    const scope = new AbortController();
    const pending = Promise.withResolvers();
    let calls = 0;
    const operation = changeVideoState(() => { calls++; return pending.promise; }, scope.signal, published, "delete");
    await assert.rejects(changeVideoState(assert.fail, scope.signal, published, "delete"), { kind: "busy" });
    await assert.rejects(saveMetadata(assert.fail, scope.signal, null, row), { kind: "busy" });
    scope.abort();
    pending.resolve(detail);
    await assert.rejects(operation, { name: "AbortError" });
    assert.equal(calls, 1);
});
