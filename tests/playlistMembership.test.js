import test from "node:test";
import assert from "node:assert/strict";
import { changeMembership, playlistDetail, publicPlaylists } from "../src/api/playlistService.js";
import { guestQueue, queuePosition } from "../src/utils/playlistQueue.js";

const id = "c".repeat(24);
const first = "a".repeat(24);
const second = "b".repeat(24);
const signal = () => new AbortController().signal;
const stamp = "2026-01-01T00:00:00Z";
const video = _id => ({
    _id, title: "Test video", description: "Example", creator: "Example", category: "Music",
    thumbnail: "https://example.invalid/image", videoUrl: "https://www.youtube.com/embed/abc123DEF_-",
    duration: "01:00", views: 0, likes: 0, isPublished: true, featured: false, trending: false,
    createdAt: stamp, updatedAt: stamp, uploaded: null,
});
const row = { _id: id, name: "Mix", visibility: "public", updatedAt: stamp, description: "", creator: "Alex" };
const pagination = { currentPage: 1, totalPages: 1, hasNextPage: false, hasPrevPage: false };
const owner = { id, isOwner: true, videos: [{ id: first }] };
const detail = videos => ({
    count: videos.length, success: true,
    pagination: { ...pagination, totalPages: videos.length ? 1 : 0, limit: 100, totalVideos: videos.length },
    playlist: { ...row, isOwner: false, videoCount: videos.length, videos },
});

test("public discovery excludes private data and never treats the creator label as ownership", async () => {
    const data = {
        success: true, count: 1, playlists: [{ ...row, videoCount: 0, isOwner: true }],
        pagination: { ...pagination, limit: 10, totalPlaylists: 1 },
    };
    const result = await publicPlaylists(async (path, options) => {
        assert.equal(path, "playlists/public");
        assert.equal(options.auth, "optional");
        return data;
    }, { page: 1 }, signal());
    assert.equal(result.playlists[0].creator, "Alex");
    assert.equal(result.playlists[0].isOwner, undefined);
    data.playlists[0].visibility = "private";
    await assert.rejects(publicPlaylists(async () => data, { page: 1 }, signal()), { kind: "response" });
});

test("one detail request loads the complete visible queue in server order", async () => {
    let calls = 0;
    const result = await playlistDetail(async (path, options) => {
        calls++;
        assert.equal(path, "playlists/" + id);
        assert.equal(options.query.limit, 100);
        assert.equal(options.auth, "optional");
        return detail([video(second), video(first)]);
    }, { id, includeVideos: true }, signal());
    assert.equal(calls, 1);
    assert.deepEqual(result.videos.map(item => item.id), [second, first]);
    assert.equal(queuePosition(result.videos, second).previous, undefined);
    assert.equal(queuePosition(result.videos, second).next.id, first);
    assert.equal(queuePosition(result.videos, first).previous.id, second);
    assert.equal(queuePosition(result.videos, first).next, undefined);
    assert.equal(queuePosition(result.videos, 1), null);
});

test("empty queues are valid but duplicate, hidden and incomplete results are rejected", async () => {
    const read = result => playlistDetail(async () => result, { id, includeVideos: true }, signal());
    assert.deepEqual((await read(detail([]))).videos, []);
    const partial = detail([video(first)]);
    partial.pagination.totalVideos = 2;
    for (const data of [partial, detail([video(first), video(first)]), detail([{ ...video(first), isPublished: false }])]) {
        await assert.rejects(read(data), { kind: "response" });
    }
});

test("authenticated bodyless add and removal target the selected playlist and video", async () => {
    for (const add of [true, false]) {
        const session = signal();
        const target = add ? second : first;
        await changeMembership(async (path, options) => {
            assert.equal(path, "playlists/" + id + "/videos/" + target);
            assert.deepEqual(options, { auth: "required", method: add ? "POST" : "DELETE", signal: session });
            return { success: true };
        }, session, owner, target, add);
    }
});

test("non-owners, invalid IDs, duplicate adds and absent removals cannot dispatch a write", async () => {
    await assert.rejects(changeMembership(assert.fail, signal(), { ...owner, isOwner: false }, first, false), { status: 404 });
    await assert.rejects(changeMembership(assert.fail, signal(), owner, 1, true), TypeError);
    await assert.rejects(changeMembership(assert.fail, signal(), owner, first, true), { status: 409 });
    await assert.rejects(changeMembership(assert.fail, signal(), owner, second, false), { status: 404 });
});

test("100 visible entries block adds but unavailable slots allow server reclamation", async () => {
    const videos = Array.from({ length: 100 }, (_, i) => ({ id: String(i).padStart(24, "0") }));
    const full = { ...owner, videoCount: 100, videos };
    await assert.rejects(changeMembership(assert.fail, signal(), full, second, true), { status: 409 });
    const hidden = { ...full, videos: videos.slice(1) };
    let calls = 0;
    await changeMembership(async () => { calls++; return { success: true }; }, signal(), hidden, second, true);
    assert.equal(calls, 1);
});

test("duplicate submissions lock per playlist and logout discards a late result", async () => {
    const auth = new AbortController();
    const gate = Promise.withResolvers();
    const pending = changeMembership(() => gate.promise, auth.signal, owner, second, true);
    await assert.rejects(changeMembership(assert.fail, auth.signal, owner, second, true), { kind: "busy" });
    auth.abort();
    gate.resolve({ success: true });
    await assert.rejects(pending, { name: "AbortError" });
});

test("membership errors and uncertain writes are never automatically retried", async () => {
    for (const failure of [{ status: 409 }, { status: 404 }, { status: 429 }, { kind: "timeout" }]) {
        let calls = 0;
        await assert.rejects(changeMembership(async () => { calls++; throw failure; }, signal(), owner, second, true), failure);
        assert.equal(calls, 1);
    }
});

test("mixed guest queues keep numeric and API identities separate and skip unavailable entries", async () => {
    const ids = JSON.stringify([2, first, second, 1]);
    const result = await guestQueue(async (path, options) => {
        assert.equal(options.auth, "public");
        if (path.endsWith(second)) throw { status: 404 };
        return { success: true, video: video(first) };
    }, { ids, configured: true }, signal());
    assert.deepEqual(result.videos.map(item => item.id), [2, first, 1]);
    assert.deepEqual(result.missing, [second]);
    assert.equal(result.interrupted, false);
});

test("static guest entries survive missing configuration and temporary API failures", async () => {
    for (const configured of [false, true]) {
        const result = await guestQueue(configured ? async () => { throw { kind: "network" }; } : assert.fail,
            { ids: JSON.stringify([1, first, 2]), configured }, signal());
        assert.deepEqual(result.videos.map(item => item.id), [1, 2]);
        assert.deepEqual(result.missing, [first]);
        assert.equal(result.interrupted, configured);
    }
});
