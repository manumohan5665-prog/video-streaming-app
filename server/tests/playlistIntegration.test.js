const { test } = require("node:test");
const assert = require("node:assert/strict");
const { localSuite } = require("./helpers/playlistTestSetup");
const ctx = localSuite();
const root = "playlists";
const discover = root + "/public";
const personal = root + "/me";
const keys = (value, expected) => assert.deepEqual(Object.keys(value).sort(), expected.split(" ").sort());

test("owner CRUD, video ordering, timestamps, version and personal pagination", async () => {
    const { request, read, ids, uid, add, remove, id } = ctx;
    const created = await request("POST", root, "owner", { name: "  ab  ", description: "d".repeat(500) });
    assert.equal(created.status, 201);
    const dto = created.data.playlist;
    keys(dto, "_id name description visibility videos");
    assert.equal(dto.name, "ab");
    assert.equal(dto.visibility, "private");
    const p = { _id: id(dto._id) };
    const path = root + "/" + dto._id;
    assert.equal((await read(p)).__v, 0);
    for (const video of [ids[2], ids[1]]) assert.equal((await add(p, video)).status, 201);
    const stored = await read(p);
    assert.ok(stored.videos.every(item => item.addedAt instanceof Date));
    assert.equal(stored.__v, 2);
    const detail = await request("GET", path + "?limit=1&page=2", "owner");
    assert.equal(detail.data.playlist.isOwner, true);
    assert.equal(detail.data.playlist.videos[0]._id, String(ids[1]));
    assert.equal(detail.data.pagination.totalVideos, 2);
    const mine = await request("GET", personal, "owner");
    assert.equal(mine.data.pagination.limit, 10);
    assert.equal(mine.data.playlists[0]._id, dto._id);
    assert.equal(mine.data.playlists[0].videoCount, 2);
    const patch = await request("PATCH", path, "owner", { name: "a".repeat(100), visibility: "public" });
    assert.equal(patch.status, 200);
    keys(patch.data.playlist, "_id name description visibility createdAt updatedAt");
    assert.deepEqual((await read(p)).videos, stored.videos);
    assert.equal((await remove(p, ids[2])).status, 200);
    const final = await read(p);
    assert.equal(final.__v, 4);
    assert.deepEqual(final.videos, stored.videos.slice(1));
    assert.ok(final.user.equals(uid("owner")));
    assert.equal((await request("DELETE", path, "owner")).status, 200);
    assert.equal(await read(p), null);
    assert.equal((await request("DELETE", path, "owner")).status, 404);
});

test("private resources, optional authentication and role boundaries", async () => {
    const { request, playlist, snapshot, ids, id } = ctx;
    const p = await playlist("owner", [ids[0]]);
    const path = root + "/" + p._id;
    const before = await snapshot();
    const missing = await request("GET", root + "/" + id());
    assert.equal(missing.status, 404);
    assert.equal(missing.data.message, "Playlist not found");
    for (const actor of [undefined, "other", "admin"]) {
        assert.deepEqual(await request("GET", path, actor), missing);
        for (const [method, suffix, body] of [
            ["PATCH", "", { name: "Denied" }], ["DELETE", ""],
            ["POST", "/videos/" + ids[1]], ["DELETE", "/videos/" + ids[0]],
        ]) {
            const result = await request(method, path + suffix, actor, body);
            assert.equal(result.status, actor ? 404 : 401);
            if (actor) assert.deepEqual(result.data, missing.data);
        }
    }
    assert.equal((await request("POST", root, undefined, { name: "Denied" })).status, 401);
    assert.equal((await request("GET", personal)).status, 401);
    for (const actor of ["expired", "invalid", "stale", "inactive"]) {
        for (const endpoint of [personal, discover, path]) {
            assert.equal((await request("GET", endpoint, actor)).status, actor === "inactive" ? 403 : 401);
        }
    }
    assert.equal((await request("DELETE", "videos/" + ids[0], "owner")).status, 403);
    assert.deepEqual(await snapshot(), before);
});

test("validation and parser errors preserve every collection", async () => {
    const { request, playlist, ids, snapshot } = ctx;
    const p = await playlist();
    const path = root + "/" + p._id;
    const before = await snapshot();
    for (const body of [{}, [], { name: " " }, { name: "x" }, { name: "x".repeat(101) },
        { name: 3 }, { name: "ok", description: false }, { name: "ok", description: "d".repeat(501) },
        { name: "ok", visibility: "friends" }, { name: "ok", user: p.user },
        { name: "ok", videos: [] }, { name: "ok", __v: 1 }]) {
        for (const [method, url] of [["POST", root], ["PATCH", path]]) {
            assert.equal((await request(method, url, "owner", body)).status, 400);
        }
    }
    for (const [body, type, status] of [["{", "application/json", 400],
        ["hello", "text/plain", 415], [{ name: "x".repeat(103000) }, "application/json", 413]]) {
        assert.equal((await request("POST", root, "owner", body, type)).status, status);
    }
    for (const url of [personal, discover, path]) {
        for (const query of ["page=0", "page=10001", "limit=-1", "page=1&page=2",
            "limit=1&limit=2", "unknown=1", url === path ? "limit=101" : "limit=51"]) {
            assert.equal((await request("GET", url + "?" + query, "owner")).status, 400);
        }
    }
    for (const method of ["GET", "PATCH", "DELETE"]) {
        assert.equal((await request(method, root + "/bad", "owner", method === "PATCH" ? { name: "ok" } : undefined)).status, 400);
    }
    for (const method of ["POST", "DELETE"]) {
        for (const url of [path + "/videos/bad", root + "/bad/videos/" + ids[0]]) {
            assert.equal((await request(method, url, "owner")).status, 400);
        }
    }
    assert.deepEqual(await snapshot(), before);
});

test("public projections, owner eligibility, visible counts and stable tie ordering", async () => {
    const { request, playlist, ids, videos, id, snapshot } = ctx;
    const visible = { visibility: "public" };
    await playlist("inactive", [], visible);
    await playlist("owner", [], { ...visible, user: id() });
    const first = await playlist("other", [], visible);
    const p = await playlist("owner", [id(), ids[109], ids[3], ids[2]], visible);
    const before = await snapshot();
    const page = (await request("GET", discover + "?limit=1")).data;
    assert.equal(page.pagination.totalPlaylists, 2);
    assert.equal(page.pagination.hasNextPage, true);
    const [item] = page.playlists;
    keys(item, "_id name description visibility creator createdAt updatedAt videoCount thumbnail");
    assert.equal(item._id, String(p._id));
    assert.equal(item.creator, "owner");
    assert.equal(item.thumbnail, videos[3].thumbnail);
    assert.equal(item.videoCount, 2);
    const next = await request("GET", discover + "?page=2&limit=1", "admin");
    assert.equal(next.data.playlists[0]._id, String(first._id));
    for (const actor of [undefined, "other", "admin", "owner"]) {
        const { data } = await request("GET", root + "/" + p._id, actor);
        keys(data.playlist, "_id name description visibility createdAt updatedAt isOwner videoCount videos");
        assert.equal(data.playlist.isOwner, actor === "owner");
        assert.equal(data.playlist.videoCount, 2);
        assert.deepEqual(data.playlist.videos.map(v => v._id), [ids[3], ids[2]].map(String));
        for (const video of data.playlist.videos) {
            keys(video, "_id title thumbnail likes views isPublished createdAt updatedAt");
        }
    }
    assert.deepEqual(await snapshot(), before);
});

test("shared read and write limits isolate guests and distinct users", async () => {
    const { request, id } = ctx;
    for (let i = 0; i < 120; i++) {
        assert.equal((await request("GET", i % 2 ? discover : personal, "quota")).status, 200);
    }
    assert.equal((await request("GET", root + "/" + id(), "quota")).status, 429);
    for (const actor of [undefined, "control"]) {
        assert.equal((await request("GET", discover, actor)).status, 200);
    }
    for (let i = 0; i < 60; i++) {
        const result = i % 2 ? await request("PATCH", root + "/bad", "quota", { name: "ok" })
            : await request("DELETE", root + "/bad", "quota");
        assert.equal(result.status, 400);
    }
    assert.equal((await request("POST", root, "quota", { name: "limit" })).status, 429);
    assert.equal((await request("POST", root, "control", { name: "allowed" })).status, 201);
});
