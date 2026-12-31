import test from "node:test";
import assert from "node:assert/strict";
import { collectionChanges, deleteHistory, listCollection, recordHistory } from "../src/api/collectionService.js";
import { watchEvents } from "../src/utils/playback.js";
import { setInteraction } from "../src/api/interactionService.js";

const id = "a".repeat(24);
const stamp = "2026-01-01T00:00:00Z";
const video = {
    _id: id, title: "Travel film", description: "A walk", creator: "Alex", category: "Travel",
    thumbnail: "https://example.invalid/image", videoUrl: "https://www.youtube.com/embed/abc123DEF_-",
    duration: "01:30", views: 123, likes: 3, isPublished: true, featured: false, trending: true,
    createdAt: stamp, updatedAt: stamp, uploaded: null,
};
const scope = () => new AbortController().signal;
const page = { page: 2, limit: 12 };
const pagination = {
    currentPage: 2, limit: 12, totalVideos: 13, totalPages: 2, hasPrevPage: true, hasNextPage: false,
};
const history = { video: id, lastWatchedAt: stamp, watchCount: 2 };

for (const [kind, path, date] of [
    ["likes", "likes", "likedAt"], ["favorites", "favorites", "favoritedAt"],
    ["watchLater", "watch-later", "savedAt"], ["history", "history", "lastWatchedAt"],
]) {
    test(kind + " reads a scoped, paginated list without forwarding internal query fields", async () => {
        const signal = scope();
        const result = await listCollection(async (url, options) => {
            assert.equal(url, "users/me/" + path);
            assert.deepEqual(options, { auth: "required", signal, query: page });
            return { success: true, pagination, count: 1, videos: [{ video, [date]: stamp, watchCount: 2 }] };
        }, { ...page, kind, version: 4 }, signal);
        assert.equal(result.videos[0].id, id);
        assert.equal(result.videos[0].watchCount, kind === "history" ? 2 : undefined);
        assert.equal(result.videos[0].views, 123);
        assert.deepEqual(result.pagination, pagination);
    });
}

test("empty last page reflects the reduced total after removal", async () => {
    const data = await listCollection(async () => ({
        success: true, count: 0, videos: [], pagination: { ...pagination, totalVideos: 12, totalPages: 1 },
    }), { ...page, kind: "likes" }, scope());
    assert.equal(data.pagination.totalPages, 1);
    assert.deepEqual(data.videos, []);
});

test("rejects malformed watch metadata, unpublished rows and unrecognized collections", async () => {
    for (const patch of [{ watchCount: 0 }, { lastWatchedAt: "invalid" }, { video: { ...video, isPublished: false } }]) {
        await assert.rejects(listCollection(async () => ({
            success: true, count: 1, pagination, videos: [{ ...history, video, ...patch }],
        }), { kind: "history", ...page }, scope()), { kind: "response" });
    }
    await assert.rejects(listCollection(assert.fail, { kind: "historyItem", ...page }, scope()));
});

test("one personal watch and one public view per playing navigation, including remounts", async () => {
    const session = scope();
    const jobs = [];
    let views = 0;
    let watches = 0;
    const request = async (path, options) => {
        assert.equal(options.method, "POST");
        if (path.endsWith("/view")) {
            assert.equal(options.auth, "public");
            return { success: true, video: { _id: id, title: video.title, views: ++views } };
        }
        assert.equal(path, "videos/" + id + "/history");
        assert.equal(options.auth, "required");
        watches++;
        return { success: true, history };
    };
    for (const location of [{}, {}]) {
        for (let mount = 0; mount < 2; mount++) {
            const watch = watchEvents(location, id, request, () => {}, assert.fail,
                () => jobs.push(recordHistory(request, session, id)));
            for (const data of [3, 1, 2, 1]) watch.events.onStateChange({ data });
            watch.dispose();
        }
    }
    await Promise.all(jobs);
    assert.equal(views, 2);
    assert.equal(watches, 2);
});

test("history removal and explicit clear wait for pending writes without replaying timeouts", async () => {
    const session = scope();
    const paths = [];
    const delayed = Promise.withResolvers();
    const request = async (path, options) => {
        paths.push(path);
        assert.equal(options.auth, "required");
        if (options.method === "POST") return delayed.promise;
        assert.equal(options.method, "DELETE");
        return { success: true, removed: true, deletedCount: 0 };
    };
    const watch = recordHistory(request, session, id);
    const remove = deleteHistory(request, session, id);
    const clear = deleteHistory(request, session, null);
    await Promise.resolve();
    assert.equal(paths.length, 1);
    delayed.reject(new Error("timeout"));
    await assert.rejects(watch, /timeout/);
    await Promise.all([remove, clear]);
    assert.deepEqual(paths, ["videos/" + id + "/history", "users/me/history/" + id, "users/me/history"]);
    await assert.rejects(deleteHistory(assert.fail, session, undefined));
});

test("logout cancels queued history work and invalidation is isolated by account and collection", async () => {
    const account = new AbortController();
    const a = account.signal;
    const b = scope();
    await setInteraction(async () => ({ success: true, isFavorite: false }), a, id, "favorite", false);
    assert.equal(collectionChanges(a, "favorites").snapshot(), 1);
    assert.equal(collectionChanges(b, "favorites").snapshot(), 0);
    const clear = deleteHistory(assert.fail, a, null);
    account.abort();
    await assert.rejects(clear, { name: "AbortError" });
    assert.equal(collectionChanges(a, "history").snapshot(), 0);
});
