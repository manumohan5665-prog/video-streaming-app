import test from "node:test";
import assert from "node:assert/strict";
import { createApiConfig, endpoints } from "../src/config/api.js";
import { readSession } from "../src/api/authService.js";

const original = globalThis.fetch;
globalThis.fetch = () => assert.fail("Unexpected Fetch");
test.after(() => { globalThis.fetch = original; });
const { createAuthSession } = await import("../src/utils/authSession.js");

function account(letter = "a") {
    return {
        success: true,
        token: "fixture." + letter + ".test",
        user: {
            id: letter.repeat(24), name: letter, email: letter + "@example.invalid",
            avatar: "", role: "user", isActive: true,
        },
    };
}

const me = endpoints.auth.me;
const required = { auth: "required" };
const denied = () => Response.json({ success: false }, { status: 401 });
const cancelled = { kind: "cancelled" };

function fixture(reply = () => Response.json(account())) {
    const calls = [];
    const store = createAuthSession({
        getConfig: () => createApiConfig("https://fixture.invalid/api"),
        fetchImpl(url, options) {
            calls.push({ url, ...options });
            return reply(options);
        },
    });
    const { establishSession } = store.actions;
    const login = (letter) => establishSession(() => account(letter));
    return { ...store.actions, store, state: store.getSnapshot, calls, login };
}

test("initial guest and fresh store never restore credentials or fetch", async () => {
    const a = fixture();
    await a.login();
    const b = fixture();
    assert.deepEqual(b.state(), { status: "guest", user: null });
    await assert.rejects(b.refreshUser(), { kind: "auth" });
    await assert.rejects(b.request(me, required), { kind: "auth" });
    assert.equal(b.calls.length, 0);
});

test("login response yields immutable identity and only display fields", () => {
    const data = account();
    Object.assign(data.user, { password: "fixture", token: data.token, currentPassword: "fixture" });
    const { user, session } = readSession(data);
    assert.ok(Object.isFrozen(session) && Object.isFrozen(user));
    assert.notEqual(readSession(data).session, session);
    assert.deepEqual(Object.keys(user), ["id", "name", "email", "avatar", "role"]);
});

test("malformed login or signup-only responses cannot establish sessions", async () => {
    const a = fixture();
    const data = account();
    for (const result of [null, { ...data, success: false }, { ...data, token: undefined },
        { ...data, token: "bad" }, { ...data, user: { ...data.user, role: "unknown" } },
        { ...data, user: { ...data.user, id: "1" } }]) {
        await assert.rejects(a.establishSession(() => result), { kind: "response" });
        assert.equal(a.state().status, "guest");
    }
});

test("authentication publishes loading then authenticated without credentials", async () => {
    const a = fixture();
    const pending = a.login();
    assert.equal(a.state().status, "loading");
    await pending;
    assert.equal(a.state().status, "authenticated");
    assert.doesNotMatch(JSON.stringify(a.state()), /fixture|token|password/i);
});

test("logout and switch remove old user and preserve synthetic guest storage", async (t) => {
    for (const key of ["localStorage", "sessionStorage", "document"]) {
        const prior = Object.getOwnPropertyDescriptor(globalThis, key);
        const touched = t.mock.fn(() => ({ "streamly-favourites": "[2]" }));
        Object.defineProperty(globalThis, key, { configurable: true, get: touched });
        t.after(() => {
            if (prior) Object.defineProperty(globalThis, key, prior);
            else delete globalThis[key];
            assert.equal(touched.mock.callCount(), 0);
        });
    }
    const a = fixture();
    await a.login();
    await a.login("b");
    assert.equal(a.state().user.name, "b");
    assert.ok(!JSON.stringify(a.state()).includes(account().user.id));
    a.logout();
    assert.deepEqual(a.state(), { status: "guest", user: null });
});

test("public, optional guest and current bearer requests use the correct identity", async () => {
    const a = fixture();
    await a.request("videos", { auth: "optional" });
    await a.login();
    await a.request("videos");
    await a.request(me, required);
    await a.login("b");
    await a.request(me, required);
    assert.deepEqual(a.calls.map((c) => c.headers.get("Authorization")),
        [null, null, "Bearer " + account().token, "Bearer " + account("b").token]);
});

test("concurrent current-user loads share one authenticated GET and update the profile", async () => {
    const data = account();
    data.user.name = "Updated";
    const a = fixture(() => Response.json(data));
    await a.login();
    const first = a.refreshUser();
    assert.equal(first, a.refreshUser());
    await first;
    assert.equal(a.calls.length, 1);
    assert.equal(a.calls[0].method, "GET");
    assert.ok(a.calls[0].url.endsWith("/api/auth/me"));
    assert.equal(a.state().user.name, "Updated");
});

test("profile update preserves identity for outstanding authenticated requests", async () => {
    const pending = Promise.withResolvers();
    let count = 0;
    const a = fixture(() => count++ ? Response.json(account()) : pending.promise);
    await a.login();
    const old = a.request(me, required);
    await a.refreshUser();
    pending.resolve(denied());
    await assert.rejects(old, { status: 401 });
    assert.equal(a.state().status, "guest");
});

test("concurrent current-session 401s invalidate only once", async () => {
    const a = fixture(denied);
    await a.login();
    let notices = 0;
    a.store.subscribe(() => notices++);
    const results = await Promise.allSettled([a.request(me, required), a.request(me, required)]);
    assert.ok(results.every((result) => result.status === "rejected"));
    assert.equal(notices, 1);
    assert.equal(a.state().status, "guest");
});

test("confirmed deactivation ends the session", async () => {
    const a = fixture(() => Response.json({ success: false, message: "Your account has been deactivated" },
        { status: 403 }));
    await a.login();
    await assert.rejects(a.refreshUser(), { code: "ACCOUNT_DEACTIVATED" });
    assert.equal(a.state().user, null);
});

test("failed public login leaves the current account intact", async () => {
    const a = fixture(denied);
    await a.login();
    await assert.rejects(a.establishSession(() => a.request(endpoints.auth.login, { method: "POST" })),
        { status: 401 });
    assert.equal(a.state().user.name, "a");
});

for (const [label, reply, kind] of [
    ["ordinary 403", () => new Response(null, { status: 403 }), "http"],
    ["server failure", () => new Response(null, { status: 503 }), "http"],
    ["network failure", () => { throw new TypeError(); }, "network"],
    ["wrong user", () => Response.json(account("b")), "response"],
    ["malformed response", () => Response.json({ success: true }), "response"],
]) {
    test(label + " preserves the existing authenticated user", async () => {
        const a = fixture(reply);
        await a.login();
        const user = a.state().user;
        await assert.rejects(a.refreshUser(), { kind });
        assert.equal(a.state().user, user);
        assert.equal(a.state().status, "authenticated");
    });
}

test("caller cancellation preserves session", async () => {
    const a = fixture();
    await a.login();
    const controller = new AbortController();
    const pending = a.refreshUser(controller.signal);
    controller.abort();
    await assert.rejects(pending, cancelled);
    assert.equal(a.state().status, "authenticated");
});

for (const [label, reply, switchAccount] of [
    ["late success after logout", () => Response.json(account()), false],
    ["late success after account switch", () => Response.json(account()), true],
    ["late 401 after account switch", denied, true],
]) {
    test(label + " cannot restore or erase current state", async () => {
        const pending = Promise.withResolvers();
        const a = fixture(() => pending.promise);
        await a.login();
        const old = a.refreshUser();
        if (switchAccount) await a.login("b");
        else a.logout();
        assert.ok(a.calls[0].signal.aborted);
        pending.resolve(reply());
        await assert.rejects(old, cancelled);
        assert.equal(a.state().user?.name, switchAccount ? "b" : undefined);
    });
}

test("equivalent pending attempt is shared and newer attempt wins", async () => {
    const pending = Promise.withResolvers();
    const a = fixture();
    const load = () => pending.promise;
    const first = a.establishSession(load);
    assert.equal(first, a.establishSession(load));
    await Promise.resolve();
    await a.login("b");
    pending.resolve(account());
    await assert.rejects(first, cancelled);
    assert.equal(a.state().user.name, "b");
});

test("a late failed attempt cannot clear a newer session", async () => {
    const pending = Promise.withResolvers();
    const a = fixture();
    const old = a.establishSession(() => pending.promise);
    await Promise.resolve();
    await a.login("b");
    pending.reject(new Error("fixture"));
    await assert.rejects(old, cancelled);
    assert.equal(a.state().user.name, "b");
});

test("same account with replacement credentials cancels previous requests", async () => {
    const pending = Promise.withResolvers();
    let count = 0;
    const a = fixture(() => count++ ? Response.json(account()) : pending.promise);
    await a.login();
    const old = a.refreshUser();
    await a.establishSession(() => ({ ...account(), token: "fixture.new.test" }));
    assert.ok(a.calls[0].signal.aborted);
    pending.resolve(denied());
    await assert.rejects(old, cancelled);
    await a.refreshUser();
    assert.equal(a.calls[1].headers.get("Authorization"), "Bearer fixture.new.test");
});

test("provider cleanup rejects late results and supports StrictMode remount", async () => {
    const pending = Promise.withResolvers();
    const a = fixture();
    const dispose = a.store.mount();
    const old = a.establishSession(() => pending.promise);
    await Promise.resolve();
    dispose();
    await assert.rejects(a.login(), cancelled);
    a.store.mount();
    pending.resolve(account());
    await assert.rejects(old, cancelled);
    assert.equal(a.state().status, "guest");
    await a.login("b");
    assert.equal(a.state().user.name, "b");
});

test("repeated logout publishes guest once and removes bearer access without a logout request", async () => {
    const a = fixture();
    await a.login();
    let updates = 0;
    a.store.subscribe(() => updates++);
    a.logout();
    a.logout();
    assert.equal(updates, 1);
    assert.deepEqual(a.state(), { status: "guest", user: null });
    await assert.rejects(a.request(me, required), { kind: "auth" });
    assert.equal(a.calls.length, 0);
    await a.request("videos", { auth: "optional" });
    assert.equal(a.calls[0].headers.has("Authorization"), false);
});

test("logout aborts an in-flight login even before the first session exists", async () => {
    const a = fixture();
    const pending = Promise.withResolvers();
    let signal;
    const attempt = a.establishSession((current) => {
        signal = current;
        return pending.promise;
    });
    await Promise.resolve();
    a.logout();
    assert.ok(signal.aborted);
    pending.resolve(account());
    await assert.rejects(attempt, cancelled);
    assert.deepEqual(a.state(), { status: "guest", user: null });
});

for (const outcome of ["success", "401"]) {
    test("logout then login isolates account B from account A's late " + outcome, async () => {
        const pending = Promise.withResolvers();
        const a = fixture(() => pending.promise);
        await a.login();
        const first = a.refreshUser();
        a.logout();
        assert.ok(a.calls[0].signal.aborted);
        await a.login("b");
        const second = a.state();
        pending.resolve(outcome === "401" ? denied() : Response.json(account()));
        await assert.rejects(first, cancelled);
        assert.equal(a.state(), second);
        assert.equal(second.user.id, account("b").user.id);
    });
}

for (const message of ["Token expired, please login again", "Invalid authentication token",
    "Session expired. Please login again"]) {
    test("authenticated 401 clears the session for " + message, async () => {
        const a = fixture(() => Response.json({ success: false, message }, { status: 401 }));
        await a.login();
        await assert.rejects(a.refreshUser(), { status: 401 });
        assert.deepEqual(a.state(), { status: "guest", user: null });
        await assert.rejects(a.refreshUser(), { kind: "auth" });
        assert.equal(a.calls.length, 1);
    });
}

test("logout cancels account requests but leaves independent guest browsing usable", async () => {
    const pending = Promise.withResolvers();
    const a = fixture(() => pending.promise.then(() => Response.json({ success: true })));
    await a.login();
    const member = a.request("playlists/public", { auth: "optional" });
    const guest = a.request("videos");
    a.logout();
    assert.equal(a.calls[0].signal.aborted, true);
    assert.equal(a.calls[1].signal.aborted, false);
    pending.resolve();
    await assert.rejects(member, cancelled);
    assert.deepEqual(await guest, { success: true });
});
