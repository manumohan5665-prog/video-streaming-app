import test from "node:test";
import assert from "node:assert/strict";
import videos from "../src/data/videos.js";
import { createAuthSession } from "../src/utils/authSession.js";
import {
    guestApiKey, readGuestCollection, rememberVideo, resolveStaticVideos,
    saveGuestChanges, toggleId, videoReference,
} from "../src/utils/guestVideos.js";

const api = "0".repeat(23) + "1";
const other = "a".repeat(24);
const recent = "streamly-recently-watched";
const lists = "streamly-playlists";
const playlist = { id: 101, name: "Local", description: "", videoIds: [1, 3] };
const keys = ["streamly-favourites", "streamly-watch-later", "streamly-liked-videos"];

function storage(t) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    const data = new Map();
    const stub = {
        getItem: key => data.get(key) ?? null,
        setItem: (key, value) => data.set(key, value),
    };
    Object.defineProperty(globalThis, "localStorage", { configurable: true, value: stub });
    t.after(() => {
        if (previous) Object.defineProperty(globalThis, "localStorage", previous);
        else delete globalThis.localStorage;
    });
    return data;
}

test("numeric routes and all-digit ObjectIds never alias each other", () => {
    for (const value of [1, "1"]) assert.deepEqual(videoReference(value), { source: "static", id: 1 });
    assert.deepEqual(videoReference(api), { source: "api", id: api });
    assert.deepEqual(videoReference(other.toUpperCase()), { source: "api", id: other });
    for (const value of [0, -1, 1.5, "1e0", "", "../1", [], null, Number.MAX_SAFE_INTEGER + 1]) {
        assert.equal(videoReference(value), null);
    }
});

test("missing items are skipped without deleting references or reordering known videos", () => {
    const ids = Object.freeze([3, api, 9999, 1]);
    assert.deepEqual(resolveStaticVideos(ids, videos).map(v => v.id), [3, 1]);
});

for (const key of keys) {
    test(key + " toggles API entries separately from original storage", t => {
        const data = storage(t);
        data.set(key, "[ 1, 2 ]");
        const original = readGuestCollection(key);
        const added = toggleId(original, api);
        saveGuestChanges(key, original, added);
        assert.equal(data.get(key), "[ 1, 2 ]");
        assert.deepEqual(readGuestCollection(key), [1, 2, api]);
        saveGuestChanges(key, added, toggleId(added, api));
        assert.deepEqual(readGuestCollection(key), original);
        assert.equal(data.get(key), "[ 1, 2 ]");
    });
}

test("ordered mixed playlist persists edits without replacing legacy metadata", t => {
    const data = storage(t);
    const raw = JSON.stringify([playlist], null, 2);
    data.set(lists, raw);
    const mixed = [{ ...playlist, videoIds: [api, 1, other, 3] }];
    saveGuestChanges(lists, [playlist], mixed);
    assert.equal(data.get(lists), raw);
    assert.deepEqual(readGuestCollection(lists), mixed);
    const edited = [{ ...playlist, videoIds: [api, other, 3, 5] }];
    saveGuestChanges(lists, mixed, edited);
    assert.deepEqual(readGuestCollection(lists), edited);
    assert.deepEqual(JSON.parse(data.get(lists))[0].videoIds, [3, 5]);
    saveGuestChanges(lists, edited, []);
    assert.deepEqual(JSON.parse(data.get(guestApiKey(lists))), []);
});

test("API history retains the six numeric references and deduplicates repeats", t => {
    const data = storage(t);
    const local = [1, 2, 3, 4, 5, 6];
    data.set(recent, JSON.stringify(local));
    let next = local;
    for (let i = 1; i <= 8; i++) next = rememberVideo(next, String(i).padStart(24, "0"));
    assert.equal(next.length, 12);
    assert.equal(rememberVideo(next, next[0]), next);
    saveGuestChanges(recent, local, next);
    assert.deepEqual(readGuestCollection(recent), next);
    assert.equal(data.get(recent), JSON.stringify(local));
    const moved = rememberVideo(next, 4);
    saveGuestChanges(recent, next, moved);
    assert.deepEqual(readGuestCollection(recent), moved);
    saveGuestChanges(recent, moved, []);
    assert.deepEqual(readGuestCollection(recent), []);
});

test("malformed extra records and unknown playlists never rewrite guest storage on read", t => {
    const data = storage(t);
    data.set(lists, JSON.stringify([playlist]));
    data.set(guestApiKey(lists), JSON.stringify([{ playlistId: 999, entries: [{ index: 0, id: api }] }]));
    assert.deepEqual(readGuestCollection(lists), [playlist]);
    const key = guestApiKey(recent);
    data.set(key, "{");
    assert.deepEqual(readGuestCollection(recent), []);
    assert.equal(data.get(key), "{");
    data.set(key, JSON.stringify([null, { index: -1, id: api }, { index: 1, id: 1 },
        { index: 0, id: other }, { index: 1, id: other.toUpperCase() }]));
    assert.deepEqual(readGuestCollection(recent), [other]);
});

test("blocked and full storage keep the in-memory list usable", t => {
    storage(t);
    localStorage.getItem = localStorage.setItem = () => { throw Error("blocked"); };
    const initial = readGuestCollection(recent);
    const next = rememberVideo(initial, api);
    saveGuestChanges(recent, initial, next);
    assert.deepEqual(next, [api]);
});

test("sign-in, switching and logout do not touch guest collections or upload data", async t => {
    const data = storage(t);
    for (const key of [...keys, recent]) saveGuestChanges(key, [], [1, api]);
    saveGuestChanges(lists, [], [{ ...playlist, videoIds: [api, 1] }]);
    const before = new Map(data);
    const store = createAuthSession({ fetchImpl: () => assert.fail("Unexpected upload") });
    for (const letter of ["a", "b"]) {
        await store.actions.establishSession(() => ({
            success: true, token: "mock.synthetic.fixture",
            user: { id: letter.repeat(24), email: letter + "@example.invalid", role: "user", name: letter, avatar: "" },
        }));
    }
    store.actions.logout();
    assert.deepEqual(data, before);
});
