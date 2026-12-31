import test from "node:test";
import assert from "node:assert/strict";
import { playbackRoute, recordWatchOnce, shareVideoUrl, watchEvents } from "../src/utils/playback.js";

test("numeric routes stay local even when a catalog is configured", () => {
    for (const configured of [false, true]) {
        assert.deepEqual(playbackRoute("2", configured), { apiId: null, localId: 2, unconfigured: false });
    }
});

test("API routes require configuration and never fall back to numeric IDs", () => {
    for (const id of ["A".repeat(24), "0".repeat(23) + "2"]) {
        assert.deepEqual(playbackRoute(id, true), { apiId: id.toLowerCase(), localId: null, unconfigured: false });
        assert.deepEqual(playbackRoute(id, false), { apiId: null, localId: null, unconfigured: true });
    }
});

test("malformed routes disable both sources and cannot be shared", () => {
    for (const id of [undefined, "0", "01", "bad", "2?playlist=private", "../account"]) {
        assert.deepEqual(playbackRoute(id, true), { apiId: null, localId: null, unconfigured: false });
        assert.throws(() => shareVideoUrl("https://example.invalid", id), TypeError);
    }
});

test("sharing removes private playlist context, other parameters and fragments", () => {
    const page = "https://example.invalid/video/2?playlist=private&extra=value#fragment";
    for (const id of [2, "a".repeat(24)]) {
        assert.equal(shareVideoUrl(page, id), "https://example.invalid/video/" + id);
    }
});

test("repeat callbacks and player remounts reuse a single public POST per location", async () => {
    const location = {};
    const id = "a".repeat(24);
    let calls = 0;
    const request = async (path, options) => {
        calls++;
        assert.equal(options.method, "POST");
        assert.equal(options.auth, "public");
        assert.equal(options.body, undefined);
        assert.ok(path.endsWith("/" + id + "/view"));
        return { success: true, video: { _id: id, title: "Example", views: calls } };
    };
    const first = recordWatchOnce(location, id, request);
    assert.equal(recordWatchOnce(location, id.toUpperCase(), request), first);
    assert.equal((await first).views, 1);
    assert.equal(recordWatchOnce(location, id, request), first);
    assert.throws(() => recordWatchOnce(location, "b".repeat(24), request));
    assert.throws(() => recordWatchOnce({}, 1, request));
    assert.equal(calls, 1);
    assert.equal((await recordWatchOnce({}, id, request)).views, 2);
});

test("a timeout or rejected view is never automatically retried", async () => {
    for (const failure of [{ kind: "timeout" }, { status: 400 }, { status: 404 }, { status: 429 }]) {
        const location = {};
        let calls = 0;
        const request = async () => { calls++; throw failure; };
        for (let i = 0; i < 2; i++) {
            await assert.rejects(recordWatchOnce(location, "a".repeat(24), request), failure);
        }
        assert.equal(calls, 1);
    }
});

test("only the first PLAYING event counts across StrictMode cleanup, pause and remount", async () => {
    const location = {};
    const id = "a".repeat(24);
    let calls = 0;
    const updates = [];
    const request = async () => {
        calls++;
        return { success: true, video: { _id: id, title: "Example", views: 12 } };
    };
    const mount = () => watchEvents(location, id, request, n => updates.push(n), assert.fail);
    const stale = mount();
    stale.dispose();
    stale.events.onStateChange({ data: 1 });
    const current = mount();
    for (const data of [-1, 0, 2, 3, 5, "1"]) current.events.onStateChange({ data });
    assert.equal(calls, 0);
    for (const data of [1, 2, 1, 0, 1]) current.events.onStateChange({ data });
    current.dispose();
    mount().events.onStateChange({ data: 1 });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(calls, 1);
    assert.deepEqual(updates, [12]);
});

test("failed players, stale completions and uncertain writes cannot update another watch", async () => {
    const id = "b".repeat(24);
    const failed = watchEvents({}, id, assert.fail, assert.fail, () => {});
    failed.events.onError();
    failed.events.onStateChange({ data: 1 });
    const pending = Promise.withResolvers();
    const first = watchEvents({}, id, () => pending.promise, assert.fail, assert.fail);
    first.events.onStateChange({ data: 1 });
    first.dispose();
    pending.resolve({ success: true, video: { _id: id, title: "Example", views: 99 } });
    let calls = 0;
    const next = watchEvents({}, id, async () => { calls++; throw new Error("timeout"); }, assert.fail, assert.fail);
    next.events.onStateChange({ data: 1 });
    await new Promise(resolve => setImmediate(resolve));
    next.events.onStateChange({ data: 1 });
    assert.equal(calls, 1);
});
