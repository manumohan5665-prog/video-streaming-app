import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createApiConfig, endpoints, getApiConfig, normalizeApiBase } from "../src/config/api.js";

const local = "http://localhost:5000/api";
const secure = "https://service.example/api";
const { apiUrl, rootUrl } = createApiConfig(secure);
const id = "a".repeat(24);
const videoId = "b".repeat(24);

test("development accepts localhost and loopback HTTP", () => {
    for (const host of ["localhost", "127.0.0.1", "[::1]"]) {
        const base = local.replace("localhost", host);
        assert.equal(normalizeApiBase(base, true), base);
    }
});

test("production accepts HTTPS and separates root from health", () => {
    assert.equal(rootUrl, "https://service.example/");
    assert.equal(apiUrl(endpoints.system.health), secure + "/health");
});

test("production rejects HTTP and development rejects remote HTTP", () => {
    assert.throws(() => createApiConfig(local), /HTTPS/);
    assert.throws(() => createApiConfig("http://localhost.example/api", true), /HTTPS/);
});

test("missing development configuration fails explicitly", () => {
    for (const value of ["", "  ", undefined]) {
        assert.throws(() => createApiConfig(value, true), /missing/);
    }
});

test("missing production configuration has no implicit local default", () => {
    assert.throws(() => createApiConfig(undefined), /missing/);
    assert.throws(getApiConfig, /VITE_API_BASE_URL/);
});

test("normalizes trailing slashes and host casing", () => {
    assert.equal(normalizeApiBase(" https://SERVICE.example:443/api/// "), secure);
});

for (const [description, inputs] of Object.entries({
    "invalid URL or prefix": ["bad", "/api", "https:///api", "https://host:65536/api",
        "https://host", "https://host/x/../api", secure + "/api"],
    "unsupported protocol": ["ftp://host/api", "file:///api", "javascript:alert(1)"],
    "embedded credentials": ["https://user:fixture@host/api", "https://@host/api"],
    "query or fragment": [secure + "?", secure + "#", secure + "?x=1", secure + "#test"],
})) {
    test("rejects base with " + description, () => {
        for (const input of inputs) assert.throws(() => createApiConfig(input));
    });
}

for (const [description, paths] of Object.entries({
    "duplicate prefix": ["api", "api/videos", "/api/videos"],
    "absolute or cross-origin URL": [secure, "https://other.example/x", "//other.example"],
    "prefix escape": ["", "/videos", "../auth", "videos/../../x", "videos\\..\\x",
        "%2e%2e/x", "%252e%252e/x", "videos//x", "videos?x", "videos#x"],
})) {
    test("rejects endpoint " + description, () => {
        for (const path of paths) assert.throws(() => apiUrl(path), /relative endpoint/);
    });
}

test("validates both IDs and preserves playlist membership order", () => {
    const member = endpoints.playlists.member;
    assert.equal(apiUrl(member(id, videoId)), secure + "/playlists/" + id + "/videos/" + videoId);
    for (const invalid of [1, "", "z".repeat(24), "../videos", id + "/like"]) {
        assert.throws(() => member(invalid, videoId), /ObjectId/);
        assert.throws(() => member(id, invalid), /ObjectId/);
    }
});

test("configured paths cover the 39 documented operations", () => {
    const reference = readFileSync(new URL("../server/docs/API.md", import.meta.url), "utf8");
    const operations = [...reference.matchAll(/^### (?:GET|POST|PATCH|PUT|DELETE) (\/\S*)/gm)];
    assert.equal(operations.length, 39);
    const expected = operations.map(([, path]) => path.replace(/:id|:videoId/g, id));
    const actual = new Set([new URL(rootUrl).pathname]);
    for (const group of Object.values(endpoints)) {
        for (const route of Object.values(group)) {
            const path = typeof route === "function" ? route(id, id) : route;
            actual.add(new URL(apiUrl(path)).pathname);
        }
    }
    assert.deepEqual(actual, new Set(expected));
});
