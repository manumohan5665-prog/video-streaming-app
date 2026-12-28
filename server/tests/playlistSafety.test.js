const { test } = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const { join } = require("node:path");
const { checkConfiguration, verifyOwner } = require("./helpers/playlistTestSetup");

const mode = { NODE_ENV: "test", VIDTUBE_PLAYLIST_TEST: "local-replica" };

test("only explicit isolated mode with no application secrets or database targets passes", () => {
    checkConfiguration(mode);
    for (const env of [{}, { ...mode, NODE_ENV: "production" }, { NODE_ENV: "test" },
        ...["MONGO_URI", "MONGODB_URI", "TEST_MONGO_URI", "JWT_SECRET"].map(key => ({
            ...mode, [key]: "synthetic",
        }))]) {
        assert.throws(() => checkConfiguration(env), /isolated local mode/);
    }
});

test("ownership requires the live child PID, exact data directory and loopback binding", () => {
    const child = { pid: 123, exitCode: null, signalCode: null };
    const config = { storage: { dbPath: "fixture" }, net: { bindIp: "127.0.0.1" } };
    const status = { pid: child.pid };
    verifyOwner(child, "fixture", config, status);
    for (const args of [
        [child, "different", config, status],
        [child, "fixture", config, { pid: 456 }],
        [{ ...child, exitCode: 0 }, "fixture", config, status],
        [child, "fixture", { ...config, net: { bindIp: "0.0.0.0" } }, status],
    ]) assert.throws(() => verifyOwner(...args), /ownership/);
});

test("both connected entry points refuse missing configuration before setup", () => {
    for (const file of ["playlistIntegration.test.js", "playlistConcurrency.test.js"]) {
        const result = spawnSync(process.execPath, [join(__dirname, file)], {
            env: { SystemRoot: process.env.SystemRoot || "" },
            encoding: "utf8", timeout: 10000, windowsHide: true,
        });
        assert.equal(result.status, 1);
        assert.match(result.stderr, /explicit isolated local mode/);
        assert.doesNotMatch(result.stdout, /Temporary playlist data/);
    }
});
