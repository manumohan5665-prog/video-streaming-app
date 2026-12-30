import test from "node:test";
import assert from "node:assert/strict";
import { login } from "../src/api/authService.js";
import { createApiConfig } from "../src/config/api.js";
import { validateLogin, loginError } from "../src/utils/login.js";

const original = globalThis.fetch;
globalThis.fetch = () => assert.fail("Unexpected Fetch");
test.after(() => { globalThis.fetch = original; });
const { createAuthSession } = await import("../src/utils/authSession.js");

const values = { email: "  DEMO@Example.invalid ", password: " fixture " };
const user = { id: "a".repeat(24), name: "Demo", email: "demo@example.invalid", avatar: "", role: "user" };
const result = { success: true, token: "mock.test.session", user };

function fixture(reply = () => Response.json(result)) {
    const calls = [];
    const store = createAuthSession({
        getConfig: () => createApiConfig("https://fixture.invalid/api"),
        fetchImpl(url, options) {
            calls.push({ url, ...options });
            return reply();
        },
    });
    return { ...store.actions, calls, state: store.getSnapshot };
}

test("login requires email and nonblank password", () => {
    assert.deepEqual(Object.keys(validateLogin({})), ["email", "password"]);
    assert.ok(validateLogin({ ...values, email: "bad" }).email);
    assert.ok(validateLogin({ ...values, password: "   " }).password);
});

test("login accepts short nonblank values and enforces UTF-8 byte ceiling", () => {
    for (const password of ["x", "é".repeat(36)]) {
        assert.deepEqual(validateLogin({ ...values, password }), {});
    }
    assert.ok(validateLogin({ ...values, password: "é".repeat(36) + "x" }).password);
});

test("public login sends only normalized email and unchanged password", async () => {
    const a = fixture();
    const pending = login(a, { ...values, role: "admin", remember: true });
    assert.equal(a.state().status, "loading");
    assert.deepEqual(await pending, user);
    assert.deepEqual(a.state(), { status: "authenticated", user });
    const [call] = a.calls;
    assert.equal(call.method, "POST");
    assert.equal(call.url, "https://fixture.invalid/api/auth/login");
    assert.equal(call.headers.has("Authorization"), false);
    assert.equal(call.credentials, "omit");
    assert.deepEqual(JSON.parse(call.body), { email: user.email, password: values.password });
    await a.request("auth/me", { auth: "required" });
    assert.equal(a.calls[1].headers.get("Authorization"), "Bearer " + result.token);
    assert.equal(fixture().state().status, "guest");
});

test("malformed sessions and mismatched accounts are rejected", async () => {
    for (const data of [null, { success: true, user }, { ...result, token: "invalid" },
        { ...result, user: { ...user, email: "another@example.invalid" } }]) {
        const a = fixture(() => Response.json(data));
        await assert.rejects(login(a, values), { kind: "response" });
        assert.equal(a.state().status, "guest");
    }
});

for (const [status, pattern] of [[400, /Check your email/], [401, /Invalid email or password/],
    [403, /deactivated/], [429, /30 seconds/], [500, /try again later/]]) {
    test("HTTP " + status + " preserves existing session without retry or detail leakage", async () => {
        const message = status === 403 ? "Your account has been deactivated" : "private details";
        const a = fixture(() => Response.json({ success: false, message },
            { status, headers: { "Retry-After": "30" } }));
        await a.establishSession(() => result);
        await assert.rejects(login(a, values), (error) => {
            assert.match(loginError(error), pattern);
            assert.doesNotMatch(loginError(error), /private/);
            return true;
        });
        assert.equal(a.calls.length, 1);
        assert.equal(a.calls[0].headers.has("Authorization"), false);
        assert.deepEqual(a.state().user, user);
    });
}

test("late success after caller cancellation never signs in", async () => {
    const pending = Promise.withResolvers();
    const a = fixture(() => pending.promise);
    const controller = new AbortController();
    const attempt = login(a, values, controller.signal);
    await Promise.resolve();
    controller.abort();
    pending.resolve(Response.json(result));
    await assert.rejects(attempt, { kind: "cancelled" });
    assert.equal(a.state().status, "guest");
});

test("connection failures stay private and leave the guest session usable", async () => {
    const a = fixture(() => { throw Error("private"); });
    await assert.rejects(login(a, values), (error) => loginError(error).includes("connection"));
    assert.equal(a.state().status, "guest");
    assert.equal(a.calls.length, 1);
});
