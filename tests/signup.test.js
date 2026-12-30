import test from "node:test";
import assert from "node:assert/strict";
import { createApiConfig } from "../src/config/api.js";
import { signup } from "../src/api/authService.js";
import { signupError, validateSignup } from "../src/utils/signup.js";

const original = globalThis.fetch;
globalThis.fetch = () => assert.fail("Unexpected Fetch");
test.after(() => { globalThis.fetch = original; });
const { createAuthSession } = await import("../src/utils/authSession.js");

const form = {
    name: "  Demo User ", email: " DEMO@Example.invalid ",
    password: " fixture ", confirmPassword: " fixture ",
};
const user = {
    name: "Demo User", email: "demo@example.invalid", id: "a".repeat(24),
    avatar: "", role: "user", createdAt: "2026-12-30T00:00:00.000Z",
};
const success = { success: true, message: "Account created successfully", user };
const created = () => Response.json(success, { status: 201 });

function fixture(reply = created) {
    const calls = [];
    const store = createAuthSession({
        getConfig: () => createApiConfig("https://fixture.invalid/api"),
        fetchImpl(url, options) {
            calls.push({ url, ...options });
            return reply(options);
        },
    });
    return { calls, ...store.actions, state: store.getSnapshot };
}

test("all four fields are required", () => {
    assert.deepEqual(Object.keys(validateSignup({})), Object.keys(form));
    assert.ok(validateSignup({ ...form, password: "        " }).password);
});

test("trimmed name length is 2 through 50", () => {
    for (const size of [0, 1, 2, 50, 51]) {
        const errors = validateSignup({ ...form, name: " " + "a".repeat(size) + " " });
        assert.equal(!!errors.name, size < 2 || size > 50);
    }
});

test("email needs a local part and dotted domain", () => {
    assert.deepEqual(validateSignup(form), {});
    for (const email of [" ", "a@b", "@a.b", "a b@a.b", "a@@a.b"]) {
        assert.ok(validateSignup({ ...form, email }).email);
    }
});

test("password minimum uses JS length and upper bound uses UTF-8 bytes", () => {
    for (const [password, valid] of [["1234567", false], ["12345678", true],
        ["é".repeat(36), true], ["é".repeat(36) + "x", false], ["😀".repeat(4), true]]) {
        assert.equal(!validateSignup({ ...form, password }).password, valid);
    }
});

test("confirmation compares exact password including spaces", () => {
    assert.ok(validateSignup({ ...form, confirmPassword: form.password.trim() }).confirmPassword);
});

test("public POST normalizes name and email and excludes protected fields", async () => {
    const a = fixture();
    const result = await signup(a.request, { ...form, role: "admin", tokenVersion: 3, isActive: true });
    assert.equal(a.calls.length, 1);
    const [call] = a.calls;
    assert.equal(call.url, "https://fixture.invalid/api/auth/signup");
    assert.equal(call.method, "POST");
    assert.equal(call.headers.get("Content-Type"), "application/json");
    assert.equal(call.credentials, "omit");
    assert.deepEqual(JSON.parse(call.body), { name: user.name, email: user.email, password: form.password });
    assert.equal(result.id, user.id);
    assert.deepEqual(a.state(), { status: "guest", user: null });
});

test("existing session stays intact and its bearer token is never sent", async () => {
    const a = fixture();
    await a.establishSession(() => ({ ...success, token: "mock.session.test",
        user: { ...user, id: "b".repeat(24), email: "other@example.invalid" } }));
    const prior = a.state();
    await signup(a.request, form);
    assert.equal(a.calls[0].headers.has("Authorization"), false);
    assert.equal(a.state(), prior);
});

test("registration never accesses persistent storage or cookies", async (t) => {
    for (const key of ["document", "localStorage", "sessionStorage"]) {
        const prior = Object.getOwnPropertyDescriptor(globalThis, key);
        const get = t.mock.fn();
        Object.defineProperty(globalThis, key, { get, configurable: true });
        t.after(() => {
            if (prior) Object.defineProperty(globalThis, key, prior);
            else delete globalThis[key];
            assert.equal(get.mock.callCount(), 0);
        });
    }
    await signup(fixture().request, form);
});

test("malformed, privileged or token-bearing signup results are rejected", async () => {
    for (const data of [null, {}, { ...success, success: false }, { ...success, token: "fixture" },
        ...[{ id: "bad" }, { role: "admin" }, { createdAt: null }, { email: "wrong@example.invalid" }]
            .map((patch) => ({ ...success, user: { ...user, ...patch } }))]) {
        const a = fixture(() => Response.json(data, { status: 201 }));
        await assert.rejects(signup(a.request, form), { kind: "response" });
        assert.equal(a.state().status, "guest");
    }
});

for (const [status, pattern] of [[400, /Invalid request/], [409, /already registered/],
    [413, /too large/], [415, /format/], [429, /60 seconds/], [500, /may have been created/]]) {
    test("safe feedback for HTTP " + status + " without retries", async () => {
        const a = fixture(() => Response.json({ message: "private trace" },
            { status, headers: { "Retry-After": "60" } }));
        await assert.rejects(signup(a.request, form), (error) => {
            assert.match(signupError(error), pattern);
            assert.doesNotMatch(signupError(error), /private/);
            return true;
        });
        assert.equal(a.calls.length, 1);
    });
}

test("network failure and unexpected errors hide internals", async () => {
    const a = fixture(() => { throw Error("private"); });
    await assert.rejects(signup(a.request, form), (error) => signupError(error).includes("Connection lost"));
    assert.doesNotMatch(signupError(Error("private")), /private/);
});

for (const kind of ["cancelled", "timeout"]) {
    test(kind + " registration has uncertain outcome and no retry", async () => {
        const a = fixture(({ signal }) => new Promise((resolve, reject) =>
            signal.addEventListener("abort", () => reject(signal.reason))));
        const controller = new AbortController();
        const pending = signup((path, opts) => a.request(path, { ...opts, timeoutMs: 25 }), form, controller.signal);
        if (kind === "cancelled") controller.abort();
        await assert.rejects(pending, (error) => error.kind === kind && signupError(error).includes("may have been created"));
        assert.equal(a.calls.length, 1);
    });
}
