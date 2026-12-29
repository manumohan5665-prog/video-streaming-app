const { test } = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const { join } = require("node:path");
const { randomBytes } = require("node:crypto");
const mongoose = require("mongoose");
const validate = require("../config/validateEnv");
const { app, startServer } = require("../server");

const settings = {
    MONGO_URI: "mongodb://127.0.0.1:1/unused",
    JWT_SECRET: randomBytes(64).toString("hex"),
    JWT_EXPIRE: "20m",
    PORT: "5000",
};

test("configuration accepts valid settings and rejects missing or invalid values", () => {
    Object.assign(process.env, settings);
    assert.doesNotThrow(validate);
    for (const [key, values] of Object.entries({
        MONGO_URI: ["", "   "], JWT_SECRET: ["", "short"],
        JWT_EXPIRE: ["", "0s", "-1h", "20", "1week"], PORT: ["0", "65536", "1.5", "invalid"],
    })) {
        for (const value of values) {
            process.env[key] = value;
            assert.throws(validate);
            process.env[key] = settings[key];
        }
    }
});

test("failed database connection never listens or returns driver details", async t => {
    Object.assign(process.env, settings);
    const listen = t.mock.method(app, "listen", assert.fail);
    t.mock.method(mongoose, "connect", async () => { throw new Error("synthetic driver details"); });
    await assert.rejects(startServer(), { message: "Database connection failed" });
    assert.equal(listen.mock.callCount(), 0);
});

test("model initialization failure stops startup before binding", async t => {
    Object.assign(process.env, settings);
    t.mock.method(mongoose, "connect", async () => {});
    const listen = t.mock.method(app, "listen", assert.fail);
    for (const model of Object.values(mongoose.models)) {
        t.mock.method(model, "init", async () => {
            if (model.modelName === "User") throw new Error("Index failure");
        });
    }
    await assert.rejects(startServer(), /Index failure/);
    assert.equal(listen.mock.callCount(), 0);
});

test("an occupied loopback port rejects startup", async t => {
    Object.assign(process.env, settings);
    t.mock.method(mongoose, "connect", async () => {});
    for (const model of Object.values(mongoose.models)) {
        t.mock.method(model, "init", async () => {});
    }
    const busy = require("node:net").createServer().listen(0, "127.0.0.1");
    await require("node:events").once(busy, "listening");
    t.after(() => new Promise(done => busy.close(done)));
    process.env.PORT = String(busy.address().port);
    await assert.rejects(startServer("127.0.0.1"), { code: "EADDRINUSE" });
});

test("real startup waits for all seven models and closes its loopback listener", async t => {
    Object.assign(process.env, settings);
    const gate = Promise.withResolvers();
    const waiting = Promise.withResolvers();
    const initialized = [];
    let connected = false;
    t.mock.method(mongoose, "connect", async () => { connected = true; });
    for (const model of Object.values(mongoose.models)) {
        t.mock.method(model, "init", async () => {
            assert.ok(connected);
            initialized.push(model.modelName);
            if (model.modelName === "Playlist") {
                waiting.resolve();
                await gate.promise;
            }
        });
    }
    const original = app.listen;
    const listen = t.mock.method(app, "listen", () => original.call(app, 0, "127.0.0.1"));
    const pending = startServer("127.0.0.1");
    await Promise.race([waiting.promise, pending.then(() => assert.fail("Early listen"))]);
    assert.equal(listen.mock.callCount(), 0);
    gate.resolve();
    const server = await pending;
    t.after(() => new Promise(done => server.close(done)));
    assert.deepEqual(initialized.sort(), ["Favorite", "Like", "Playlist", "User", "Video", "WatchHistory", "WatchLater"]);
    const url = "http://127.0.0.1:" + server.address().port;
    const root = await fetch(url);
    assert.equal(root.status, 200);
    assert.equal((await root.json()).success, true);
    const health = await fetch(url + "/api/health");
    assert.equal(health.status, 503);
    assert.equal((await health.json()).success, false);
});

async function localApi(t) {
    const server = app.listen(0, "127.0.0.1");
    t.after(() => new Promise(done => server.close(done)));
    await require("node:events").once(server, "listening");
    return "http://127.0.0.1:" + server.address().port;
}

async function expectPrivateError(response, status, message) {
    assert.equal(response.status, status);
    assert.match(response.headers.get("content-type"), /^application\/json/);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    assert.deepEqual(await response.json(), { success: false, message });
}

test("unmatched API paths and methods return private JSON without echoing input", async t => {
    const base = await localApi(t);
    for (const [method, path] of [["GET", "/api/unknown?value=sample"], ["PATCH", "/api/auth/me"]]) {
        await expectPrivateError(await fetch(base + path, { method }), 404, "API route not found");
    }
    const preflight = await fetch(base + "/api/auth/me", { method: "OPTIONS",
        headers: { Origin: "http://localhost:5173", "Access-Control-Request-Method": "GET" } });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get("access-control-allow-origin"), "http://localhost:5173");
    assert.equal(preflight.headers.get("x-content-type-options"), "nosniff");
});

test("invalid URL encoding returns private JSON before a controller runs", async t => {
    const base = await localApi(t);
    await expectPrivateError(await fetch(base + "/api/videos/%ZZ"), 400, "Invalid request");
});

test("unexpected errors never expose stack traces or internal messages", async t => {
    const base = await localApi(t);
    t.mock.method(app.response, "json", () => { throw new Error("synthetic internal details"); }, { times: 1 });
    await expectPrivateError(await fetch(base + "/"), 500, "Internal server error");
});

test("connected commands reject missing opt-in and supplied database targets before setup", () => {
    for (const suite of ["startup", "auth"]) {
        for (const env of [{}, {
            NODE_ENV: "test", VIDTUBE_PLAYLIST_TEST: "local-replica", MONGO_URI: "synthetic",
        }]) {
            const result = spawnSync(process.execPath, [join(__dirname, suite + "Integration.test.js")], {
                env: { SystemRoot: process.env.SystemRoot || "", ...env },
                encoding: "utf8", timeout: 10000, windowsHide: true,
            });
            assert.equal(result.status, 1);
            assert.match(result.stderr, /explicit isolated local mode/);
            assert.doesNotMatch(result.stdout, /Temporary playlist data/);
        }
    }
});
