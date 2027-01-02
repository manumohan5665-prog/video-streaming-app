const { test } = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const { join } = require("node:path");
const { randomBytes } = require("node:crypto");
const mongoose = require("mongoose");
const validate = require("../config/validateEnv");
const { browserOrigins, browserAccess } = require("../config/browserAccess");
// Exercise the default local policy independently of shell deployment settings.
process.env.NODE_ENV = "test";
delete process.env.CORS_ORIGINS;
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

async function localApi(t, application = app) {
    const server = application.listen(0, "127.0.0.1");
    t.after(() => new Promise(done => server.close(done)));
    await require("node:events").once(server, "listening");
    return "http://127.0.0.1:" + server.address().port;
}

test("browser origins default to local development or same-origin production", () => {
    for (const NODE_ENV of [undefined, "test", "development"]) {
        assert.deepEqual(browserOrigins({ NODE_ENV }), ["http://localhost:5173"]);
    }
    for (const NODE_ENV of ["production", "staging"]) assert.deepEqual(browserOrigins({ NODE_ENV }), []);
    assert.deepEqual(browserOrigins({ CORS_ORIGINS: "http://127.0.0.1:5174,http://[::1]:5174" }),
        ["http://127.0.0.1:5174", "http://[::1]:5174"]);
});

test("invalid browser configuration fails before connecting and omits supplied values", () => {
    for (const CORS_ORIGINS of ["", "*", "null", "http://localhost:5173", "http://example.invalid",
        "https://*.example.invalid", "https://example.invalid/", "https://example.invalid/a/..",
        "https://user@example.invalid", "https://example.invalid?x", "https://example.invalid#x",
        "https://example.invalid:0", "https://example.invalid:65536", "https://a..invalid",
        "https://example.invalid,", "https://example.invalid, *"]) {
        assert.throws(() => browserOrigins({ NODE_ENV: "production", CORS_ORIGINS }),
            { message: "Invalid CORS_ORIGINS configuration" });
    }
    const result = spawnSync(process.execPath, ["-e", "require('./server')"], {
        cwd: join(__dirname, ".."), windowsHide: true, encoding: "utf8", timeout: 10000,
        env: { SystemRoot: process.env.SystemRoot, NODE_ENV: "production", CORS_ORIGINS: "https://private.invalid/path" },
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Invalid CORS_ORIGINS configuration/);
    assert.doesNotMatch(result.stderr, /private\.invalid/);
});

test("production preflight grants exact configured origins and varies shared responses", async t => {
    const api = require("express")();
    api.use(browserAccess({ NODE_ENV: "production",
        CORS_ORIGINS: "https://APP.example.invalid:443, https://other.example.invalid:8443" }));
    const base = await localApi(t, api);
    const allowed = ["https://app.example.invalid", "https://other.example.invalid:8443"];
    for (const origin of [...allowed, "null", "http://localhost:5173", "https://app.example.invalid:8443",
        "https://app.example.invalid.extra", "https://other.example.invalid"]) {
        const res = await fetch(base, { method: "OPTIONS", headers: {
            Origin: origin, "Access-Control-Request-Method": "PUT",
            "Access-Control-Request-Headers": "authorization,content-type",
        } });
        assert.equal(res.status, 204);
        assert.equal(res.headers.get("access-control-allow-origin"), allowed.includes(origin) ? origin : null);
        assert.match(res.headers.get("vary"), /Origin/);
        assert.equal(res.headers.get("access-control-allow-credentials"), null);
        assert.equal(res.headers.get("access-control-allow-headers"), "Authorization,Content-Type");
        assert.match(res.headers.get("access-control-allow-methods"), /PUT/);
    }
});

test("production without a list serves direct requests without granting cross-origin reads", async t => {
    const api = require("express")();
    api.use(browserAccess({ NODE_ENV: "production" }));
    api.get("/", (req, res) => res.sendStatus(200));
    const base = await localApi(t, api);
    for (const origin of [null, "http://localhost:5173", "https://app.example.invalid"]) {
        const res = await fetch(base, { headers: origin ? { Origin: origin } : {} });
        assert.equal(res.status, 200);
        assert.equal(res.headers.get("access-control-allow-origin"), null);
        assert.match(res.headers.get("vary"), /Origin/);
    }
});

test("private failures remain protected with allowed, unrelated and absent origins", async t => {
    const base = await localApi(t);
    for (const origin of ["http://localhost:5173", "https://other.invalid", null]) {
        const res = await fetch(base + "/api/admin/videos", { headers: origin ? { Origin: origin } : {} });
        assert.equal(res.status, 401);
        assert.equal(res.headers.get("cache-control"), "private, no-store");
        assert.equal(res.headers.get("access-control-allow-origin"), origin === "http://localhost:5173" ? origin : null);
    }
});

test("allowed frontend can read actual throttling headers without database access", async t => {
    const base = await localApi(t);
    for (let attempt = 1; attempt <= 11; attempt++) {
        const res = await fetch(base + "/api/auth/login", {
            method: "POST", headers: { Origin: "http://localhost:5173", "Content-Type": "application/json" },
            body: "{}",
        });
        assert.equal(res.status, attempt <= 10 ? 400 : 429);
        assert.equal(res.headers.get("cache-control"), "private, no-store");
        if (attempt === 11) {
            assert.equal(res.headers.get("access-control-allow-origin"), "http://localhost:5173");
            const exposed = res.headers.get("access-control-expose-headers").toLowerCase().split(/,\s*/);
            for (const key of ["ratelimit", "ratelimit-policy", "retry-after"]) {
                assert.ok(exposed.includes(key) && res.headers.has(key));
            }
        }
    }
});

async function expectPrivateError(response, status, message) {
    assert.equal(response.status, status);
    assert.match(response.headers.get("content-type"), /^application\/json/);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    assert.deepEqual(await response.json(), { success: false, message });
}

test("all 28 account and admin operations reject guests with private JSON", async t => {
    const base = await localApi(t);
    const id = "a".repeat(24);
    const video = "videos/" + id;
    const playlist = "playlists/" + id;
    const member = playlist + "/videos/" + id;
    const routes = {
        GET: ["auth/me", "admin/videos", "admin/videos/" + id, video + "/interactions",
            "users/me/likes", "users/me/favorites", "users/me/watch-later", "users/me/history", "playlists/me"],
        POST: ["videos", video + "/like", video + "/favorite", video + "/watch-later",
            video + "/history", "playlists", member],
        PUT: ["auth/profile", "auth/change-password", video],
        PATCH: [playlist],
        DELETE: [video, video + "/like", video + "/favorite", video + "/watch-later",
            "users/me/history", "users/me/history/" + id, playlist, member],
    };
    assert.equal(Object.values(routes).flat().length, 28);
    for (const [method, paths] of Object.entries(routes)) {
        for (const path of paths) {
            const response = await fetch(base + "/api/" + path, { method });
            await expectPrivateError(response, 401, "Not authorized, no token provided");
        }
    }
});

test("optional playlist reads reject invalid credentials instead of using guest access", async t => {
    const base = await localApi(t);
    for (const suffix of ["public", "a".repeat(24)]) {
        const response = await fetch(base + "/api/playlists/" + suffix, {
            headers: { Authorization: "Bearer synthetic-invalid" },
        });
        await expectPrivateError(response, 401, "Invalid authentication token");
    }
});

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
    const logged = t.mock.method(console, "error", () => {});
    t.mock.method(app.response, "json", () => { throw new Error("synthetic internal details"); }, { times: 1 });
    await expectPrivateError(await fetch(base + "/"), 500, "Internal server error");
    assert.deepEqual(logged.mock.calls.map(call => call.arguments), [["Unhandled request error"]]);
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
