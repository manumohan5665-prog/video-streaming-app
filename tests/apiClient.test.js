import test from "node:test";
import assert from "node:assert/strict";
import { createApiConfig, endpoints } from "../src/config/api.js";
import { ApiError } from "../src/api/ApiError.js";

// Replace native Fetch before importing even the default client.
const nativeFetch = globalThis.fetch;
globalThis.fetch = () => assert.fail("Unexpected global fetch");
test.after(() => { globalThis.fetch = nativeFetch; });
const { createApiClient, request } = await import("../src/api/client.js");
const base = "https://fixture.invalid/api";
const path = endpoints.videos.list;
const login = endpoints.auth.login;
const session = Object.freeze({ token: "test.session.fixture" });
const required = { auth: "required" };
const ok = () => Response.json({ success: true });
const denied = () => Response.json({}, { status: 401 });

function fixture(reply = ok, provider = {}) {
    const calls = [];
    const notifications = [];
    const send = createApiClient({
        getConfig: () => createApiConfig(base),
        getSession: () => session,
        onUnauthorized: (snapshot) => notifications.push(snapshot),
        ...provider,
        fetchImpl: async (url, options) => {
            calls.push({ url, ...options });
            return reply(options);
        },
    });
    return { send, calls, notifications };
}

test("GET encodes query parameters once and preserves pagination", async () => {
    const data = { videos: [], pagination: { page: 2, totalVideos: 0 }, next: false };
    const { send, calls } = fixture(() => Response.json(data));
    const query = new URLSearchParams({ search: "a & b", page: 2 });
    assert.deepEqual(await send(path, { query }), data);
    assert.equal(calls[0].url, base + "/videos?search=a+%26+b&page=2");
    assert.equal(calls[0].method, "GET");
    assert.equal(calls[0].body, undefined);
    assert.equal(calls[0].headers.has("Content-Type"), false);
});

for (const [method, body] of Object.entries({ POST: false, PUT: 0, PATCH: { published: false }, DELETE: undefined })) {
    test(method + " serializes only supplied JSON on dynamic paths", async () => {
        const { send, calls } = fixture(() => Response.json({ id: 1 }, { status: 201 }));
        const id = "a".repeat(24);
        assert.deepEqual(await send(endpoints.videos.detail(id), { method, body }), { id: 1 });
        assert.equal(calls[0].url, base + "/videos/" + id);
        assert.equal(calls[0].method, method);
        assert.equal(calls[0].body, JSON.stringify(body));
        assert.equal(calls[0].headers.get("Content-Type"), body === undefined ? null : "application/json");
    });
}

test("missing configuration fails before fetch", async () => {
    await assert.rejects(request(path), { kind: "configuration" });
});

test("rejects absolute URLs, prefix escape and invalid request options before fetch", async () => {
    const { calls, send } = fixture();
    for (const invalid of ["https://other.invalid/x", "//other.invalid", "../x", "/api/x", "x%2fy"]) {
        await assert.rejects(send(invalid, required), { kind: "request" });
    }
    for (const options of [{ headers: { Authorization: "override" } }, { redirect: "follow" },
        { credentials: "include" }, { body: false }, { auth: "unknown" }, { method: "TRACE" },
        { timeoutMs: -1 }, { method: "POST", body: 1n }]) {
        await assert.rejects(send(path, options), { kind: "request" });
    }
    assert.equal(calls.length, 0);
});

test("public traffic skips session lookup, cookies and redirect following", async () => {
    const { send, calls } = fixture(ok, { getSession: () => assert.fail() });
    await send(path);
    assert.equal(calls[0].headers.has("Authorization"), false);
    assert.equal(calls[0].credentials, "omit");
    assert.equal(calls[0].redirect, "manual");
});

test("optional guest proceeds and required guest fails locally", async () => {
    const { send, calls } = fixture(ok, { getSession: () => null });
    await send(path, { auth: "optional" });
    await assert.rejects(send(path, required), { kind: "auth" });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].headers.has("Authorization"), false);
});

test("required and optional requests use bearer credentials", async () => {
    const { send, calls } = fixture();
    for (const auth of ["optional", "required"]) await send(path, { auth });
    for (const call of calls) assert.equal(call.headers.get("Authorization"), "Bearer " + session.token);
});

test("malformed optional credentials do not downgrade to guest", async () => {
    const { send, calls } = fixture(ok, { getSession: () => ({ token: "bad\nvalue" }) });
    await assert.rejects(send(path, { auth: "optional" }), { kind: "auth" });
    assert.equal(calls.length, 0);
});

test("rejects redirect and browser opaque redirect without replay", async () => {
    for (const response of [new Response(null, { status: 302 }), { type: "opaqueredirect", status: 0 },
        { redirected: true, status: 200 }]) {
        const { send, calls } = fixture(() => response);
        await assert.rejects(send(path, required), { kind: "redirect" });
        assert.equal(calls.length, 1);
        assert.equal(calls[0].redirect, "manual");
    }
});

test("login, public 401 and authenticated 403 do not invalidate", async () => {
    const { send, notifications } = fixture(denied);
    await assert.rejects(send(login, { method: "POST", ...required }), { status: 401 });
    await assert.rejects(send(path), { status: 401 });
    const forbidden = fixture(() => new Response(null, { status: 403 }));
    await assert.rejects(forbidden.send(path, required), { status: 403 });
    assert.deepEqual([...notifications, ...forbidden.notifications], []);
});

test("stale 401 cannot invalidate a replacement session", async () => {
    let current = session;
    const { send, notifications } = fixture(denied, { getSession: () => current });
    const pending = send(path, required);
    current = { ...session };
    await assert.rejects(pending, { status: 401 });
    assert.equal(notifications.length, 0);
    await assert.rejects(send(path, required), { status: 401 });
    assert.equal(notifications[0], current);
});

test("concurrent 401s notify once without guest retries", async () => {
    const { send, notifications, calls } = fixture(denied);
    await Promise.all(["optional", "required"].map((auth) =>
        assert.rejects(send(path, { auth }), { status: 401 })));
    assert.deepEqual(notifications, [session]);
    assert.equal(calls.length, 2);
});

test("204 and empty 200 return null", async () => {
    for (const status of [200, 204]) {
        assert.equal(await fixture(() => new Response(null, { status })).send(path), null);
    }
});

test("malformed JSON and HTML successes produce sanitized response errors", async () => {
    for (const type of ["application/json", "text/html"]) {
        const { send } = fixture(() => new Response("<html>private</html>", { headers: { "Content-Type": type } }));
        await assert.rejects(send(path), (e) => e.kind === "response" && !e.message.includes("private"));
    }
});

const codes = {
    400: "INVALID_REQUEST", 401: "UNAUTHORIZED", 403: "FORBIDDEN", 404: "NOT_FOUND",
    409: "CONFLICT", 413: "PAYLOAD_TOO_LARGE", 415: "UNSUPPORTED_MEDIA_TYPE", 429: "RATE_LIMITED",
    500: "SERVER_ERROR", 502: "BAD_GATEWAY", 503: "SERVICE_UNAVAILABLE", 504: "GATEWAY_TIMEOUT",
};
for (const [key, code] of Object.entries(codes)) {
    test("HTTP " + key + " preserves status and excludes private details", async () => {
        const status = Number(key);
        const { send } = fixture(() => Response.json({ message: "private database trace", code: "private" }, { status }));
        await assert.rejects(send(path), (e) => {
            assert.ok(e instanceof ApiError);
            assert.equal(e.kind, "http");
            assert.equal(e.code, code);
            assert.equal(e.status, status);
            assert.doesNotMatch(e.message + JSON.stringify(e), /private/);
            if (status === 429) assert.equal(e.rate.retryAfter, null);
            return true;
        });
    });
}

test("reviewed validation messages survive and gateway HTML stays private", async () => {
    const message = "Invalid email";
    await assert.rejects(fixture(() => Response.json({ message }, { status: 400 })).send(path), { message });
    await assert.rejects(fixture(() => new Response("<html>private</html>", { status: 502 })).send(path),
        { message: "Bad gateway.", status: 502 });
});

test("429 parses visible draft-7 quota and Retry-After headers", async () => {
    const headers = { "Retry-After": "12", RateLimit: "limit=60, remaining=0, reset=42" };
    const { send } = fixture(() => new Response(null, { status: 429, headers }));
    await assert.rejects(send(path), { rate: { retryAfter: 12, limit: 60, remaining: 0, reset: 42 } });
});

test("hidden quota headers stay unknown and HTTP dates are supported", async () => {
    const headers = { "Retry-After": "Thu, 01 Jan 1970 00:00:00 GMT" };
    const { send } = fixture(() => new Response(null, { status: 429, headers }));
    await assert.rejects(send(path), { rate: { retryAfter: 0, limit: null, remaining: null, reset: null } });
});

test("network errors hide details and never replay mutations", async () => {
    const { send, calls } = fixture(() => { throw new TypeError("private"); });
    await assert.rejects(send(path, { method: "POST" }), { kind: "network", message: "Unable to reach the API." });
    assert.equal(calls.length, 1);
});

test("offline hint is distinct from generic fetch failures", async (t) => {
    const previous = Object.getOwnPropertyDescriptor(globalThis, "navigator");
    Object.defineProperty(globalThis, "navigator", { value: { onLine: false }, configurable: true });
    t.after(() => Object.defineProperty(globalThis, "navigator", previous));
    await assert.rejects(fixture(() => { throw new TypeError(); }).send(path), { kind: "offline" });
});

function waitForAbort({ signal }) {
    return new Promise((resolve, reject) => signal.addEventListener("abort", () => reject(signal.reason)));
}

test("already cancelled request skips fetch", async () => {
    const { send, calls } = fixture();
    await assert.rejects(send(path, { signal: AbortSignal.abort() }), { kind: "cancelled" });
    assert.equal(calls.length, 0);
});

test("caller cancellation interrupts active fetch", async () => {
    const controller = new AbortController();
    const pending = fixture(waitForAbort).send(path, { signal: controller.signal });
    controller.abort();
    await assert.rejects(pending, { kind: "cancelled" });
});

test("cancellation during body processing suppresses a late 401", async () => {
    const controller = new AbortController();
    const { send, notifications } = fixture(() => {
        const response = denied();
        response.text = async () => {
            controller.abort();
            return "{}";
        };
        return response;
    });
    await assert.rejects(send(path, { ...required, signal: controller.signal }), { kind: "cancelled" });
    assert.equal(notifications.length, 0);
});

test("timeout interrupts active fetch separately from cancellation", async () => {
    await assert.rejects(fixture(waitForAbort).send(path, { timeoutMs: 5 }), { kind: "timeout" });
});

test("completion removes listener and clears timeout", async (t) => {
    const { signal } = new AbortController();
    const remove = t.mock.method(signal, "removeEventListener");
    const { calls, send } = fixture();
    await send(path, { signal, timeoutMs: 10 });
    assert.equal(remove.mock.callCount(), 1);
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(calls[0].signal.aborted, false);
});
