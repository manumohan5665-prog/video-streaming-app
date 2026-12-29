const { test } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const { localSuite } = require("./helpers/playlistTestSetup");
const ctx = localSuite({ application: true });

test("startup initializes all collections and the unique email index before serving", async () => {
    assert.equal(mongoose.connection.readyState, 1);
    assert.deepEqual(mongoose.modelNames().sort(),
        ["Favorite", "Like", "Playlist", "User", "Video", "WatchHistory", "WatchLater"]);
    for (const model of Object.values(mongoose.models)) {
        const indexes = await model.collection.indexes();
        assert.ok(indexes.length);
        const { toCreate } = await model.diffIndexes();
        assert.equal(toCreate.length, 0, model.modelName + " missing declared indexes");
        if (model.modelName === "User") assert.ok(indexes.some(i => i.key.email === 1 && i.unique));
    }
    const root = await fetch(ctx.base);
    assert.equal(root.status, 200);
    assert.equal(root.headers.get("x-content-type-options"), "nosniff");
    assert.equal((await root.json()).success, true);
});

test("health follows database ping availability and recovers", async t => {
    const health = () => fetch(ctx.base + "/api/health");
    const response = await health();
    assert.equal(response.status, 200);
    assert.equal((await response.json()).database, "Connected");
    const admin = t.mock.method(mongoose.connection.db, "admin", () => ({
        ping: async () => { throw new Error("synthetic failure"); },
    }));
    const unavailable = await health();
    assert.equal(unavailable.status, 503);
    assert.doesNotMatch(await unavailable.text(), /synthetic/);
    admin.mock.restore();
    assert.equal((await health()).status, 200);
});
