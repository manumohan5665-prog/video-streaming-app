import test from "node:test";
import assert from "node:assert/strict";
import {
    createPlaylist, deletePlaylist, myPlaylists, playlistDetail, playlistInput, updatePlaylist,
} from "../src/api/playlistService.js";

const id = "a".repeat(24);
const session = () => new AbortController().signal;
const fields = { name: "Walking", description: "Outdoors", visibility: "private" };
const row = { _id: id, ...fields, updatedAt: "2026-01-01T00:00:00Z", videoCount: 2, isOwner: true };
const detail = (patch = {}) => ({ success: true, playlist: { ...row, ...patch } });
const owner = { id, ...fields, updatedAt: row.updatedAt, isOwner: true };
const invalid = { kind: "response" };

test("playlist input trims metadata, defaults private and excludes membership and owner fields", () => {
    assert.deepEqual(playlistInput({ name: "  AB ", videos: [id], user: id }),
        { name: "AB", description: "", visibility: "private" });
    assert.equal(playlistInput({ name: "a".repeat(100), description: " b " }).description, "b");
    assert.equal(playlistInput({ name: "AB", description: "x".repeat(500) }).description.length, 500);
    for (const patch of [{ name: " x " }, { name: "a".repeat(101) }, { description: "x".repeat(501) },
        { name: null }, { description: 3 }, { visibility: "unlisted" }]) {
        assert.throws(() => playlistInput({ ...fields, ...patch }), { kind: "validation" });
    }
});

test("creation uses one authenticated POST with only allowed fields", async () => {
    const signal = session();
    const item = await createPlaylist(async (path, options) => {
        assert.equal(path, "playlists");
        assert.deepEqual(options, { method: "POST", auth: "required", signal, body: fields });
        return detail();
    }, signal, { ...fields, user: id, videos: [id] });
    assert.deepEqual(item, { id, ...fields });
    await assert.rejects(createPlaylist(async () => detail({ visibility: "public" }), signal, fields), invalid);
});

test("account pagination uses totalPlaylists and rejects duplicate or invalid summaries", async () => {
    const signal = session();
    const data = {
        success: true, playlists: [row], count: 1,
        pagination: { currentPage: 2, limit: 10, totalPlaylists: 11, totalPages: 2, hasPrevPage: true, hasNextPage: false },
    };
    const page = await myPlaylists(async (path, options) => {
        assert.equal(path, "playlists/me");
        assert.deepEqual(options, { auth: "required", signal, query: { page: 2, limit: 10 } });
        return data;
    }, { page: 2 }, signal);
    assert.equal(page.playlists[0].videoCount, 2);
    assert.equal(page.playlists[0].isOwner, undefined);
    await assert.rejects(myPlaylists(assert.fail, { page: -1 }, signal));
    for (const patch of [{ playlists: [{ ...row, videoCount: 101 }] }, { count: 2, playlists: [row, row],
        pagination: { ...data.pagination, totalPlaylists: 12 } }]) {
        await assert.rejects(myPlaylists(async () => ({ ...data, ...patch }), { page: 2 }, signal), invalid);
    }
});

test("optional detail accepts public readers but rejects inconsistent identity and private access", async () => {
    const guest = { id, signedIn: false };
    const item = await playlistDetail(async (path, options) => {
        assert.equal(path, "playlists/" + id);
        assert.equal(options.auth, "optional");
        return detail({ visibility: "public", isOwner: false });
    }, guest, session());
    assert.equal(item.isOwner, false);
    for (const patch of [{}, { isOwner: false }, { _id: "b".repeat(24), visibility: "public", isOwner: false }]) {
        await assert.rejects(playlistDetail(async () => detail(patch), guest, session()), invalid);
    }
    await assert.rejects(playlistDetail(async () => { throw { status: 404 }; }, guest, session()), { status: 404 });
});

test("only changed metadata goes into PATCH and unchanged drafts make no requests", async () => {
    const signal = session();
    await assert.rejects(updatePlaylist(assert.fail, signal, owner, fields), { kind: "validation" });
    const updated = await updatePlaylist(async (path, options) => {
        if (!options.method) return detail();
        assert.equal(path, "playlists/" + id);
        assert.deepEqual(options, { signal, method: "PATCH", auth: "required", body: { description: "" } });
        return detail({ description: "" });
    }, signal, owner, { ...fields, description: "  ", videos: [id] });
    assert.equal(updated.description, "");
});

test("owner recheck blocks stale edits and cross-account deletion before mutation", async () => {
    await assert.rejects(deletePlaylist(assert.fail, session(), { ...owner, isOwner: false }), { status: 404 });
    for (const patch of [{ name: "Other edit" }, { updatedAt: "2026-02-02T00:00:00Z" }]) {
        await assert.rejects(updatePlaylist(async (_, options) => {
            assert.equal(options.method, undefined);
            return detail(patch);
        }, session(), owner, { ...fields, visibility: "public" }), { status: 409 });
    }
    await assert.rejects(deletePlaylist(async () => detail({ visibility: "public", isOwner: false }),
        session(), owner), { status: 404 });
});

test("delete is bodyless and a competing save is locked only in the same session", async () => {
    const signal = session();
    const gate = Promise.withResolvers();
    const job = deletePlaylist(async (path, options) => {
        if (!options.method) return gate.promise;
        assert.equal(path, "playlists/" + id);
        assert.deepEqual(options, { auth: "required", method: "DELETE", signal });
        return { success: true };
    }, signal, owner);
    await assert.rejects(updatePlaylist(assert.fail, signal, owner, { ...fields, name: "New" }), { kind: "busy" });
    await deletePlaylist(async () => detail(), session(), owner);
    gate.resolve(detail());
    await job;
});

test("session replacement cancels the pending edit before dispatch", async () => {
    const auth = new AbortController();
    const gate = Promise.withResolvers();
    let calls = 0;
    const job = updatePlaylist(() => { calls++; return gate.promise; }, auth.signal, owner, { ...fields, name: "New" });
    auth.abort();
    gate.resolve(detail());
    await assert.rejects(job, { name: "AbortError" });
    assert.equal(calls, 1);
});

test("conflicts and uncertain writes never trigger an automatic second mutation", async () => {
    for (const failure of [{ status: 409 }, { status: 429 }, { kind: "timeout" }, { kind: "network" }]) {
        let writes = 0;
        await assert.rejects(updatePlaylist(async (_, options) => {
            if (!options.method) return detail();
            writes++;
            throw failure;
        }, session(), owner, { ...fields, name: "New" }), failure);
        assert.equal(writes, 1);
    }
});
