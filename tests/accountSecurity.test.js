import test from "node:test";
import assert from "node:assert/strict";
import { createAuthSession } from "../src/utils/authSession.js";
import { createApiConfig } from "../src/config/api.js";
import { changeError, validateChange } from "../src/utils/accountSecurity.js";
import { reauthenticationTarget } from "../src/utils/authRoutes.js";

const user = { id: "a".repeat(24), name: "Alpha", email: "a@example.invalid", avatar: "", role: "user" };
const currentPassword = " old fixture ";
const newPassword = " next fixture ";
const password = { currentPassword, newPassword, confirmPassword: newPassword };
const email = { currentPassword, email: " NEXT@Example.invalid " };
const success = { success: true, message: "Password changed successfully" };
const updated = { success: true, message: "Email updated. Sign in again.", requiresLogin: true,
    user: { ...user, email: "next@example.invalid" } };
const ok = () => Response.json(success);

test("only confirmed changes redirect to a fixed login destination once", () => {
    for (const kind of ["email", "password"]) {
        assert.equal(reauthenticationTarget(kind, "/profile"), "/login");
        assert.equal(reauthenticationTarget(kind, "/login"), null);
    }
    assert.equal(reauthenticationTarget(undefined, "/profile"), null);
    assert.equal(reauthenticationTarget("//external.invalid", "/profile"), null);
});

test("confirmed password change cancels pending authenticated requests", async () => {
    const a = await fixture(({ signal, method }) => method === "PUT" ? ok()
        : new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason))));
    const pending = a.request("users/me/likes", { auth: "required" });
    await a.changePassword(password);
    await assert.rejects(pending, { kind: "cancelled" });
    assert.equal(a.state().changed, "password");
});
async function fixture(reply = ok) {
    const calls = [];
    const store = createAuthSession({
        getConfig: () => createApiConfig("https://fixture.invalid/api"),
        fetchImpl(url, options) {
            calls.push({ url, ...options });
            return reply(options);
        },
    });
    const login = (account = user) => store.actions.establishSession(() => ({
        success: true, token: "mock.session.fixture", user: account,
    }));
    await login();
    return { ...store.actions, login, calls, state: store.getSnapshot };
}

for (const [kind, method, draft, response, path, expected] of [
    ["email", "changeEmail", email, updated, "profile", { currentPassword, email: updated.user.email }],
    ["password", "changePassword", password, success, "change-password", { currentPassword, newPassword }],
]) {
    test(kind + " sends only required fields, preserves spaces and requires a new login", async () => {
        const a = await fixture(() => Response.json(response));
        await a[method]({ ...draft, role: "admin", tokenVersion: 3, avatar: "ignored", name: "ignored" });
        const [call] = a.calls;
        assert.equal(call.url, "https://fixture.invalid/api/auth/" + path);
        assert.equal(call.method, "PUT");
        assert.ok(call.headers.get("Authorization").startsWith("Bearer "));
        assert.deepEqual(JSON.parse(call.body), expected);
        assert.deepEqual(a.state(), { status: "guest", user: null, changed: kind });
        a.acknowledgeChange();
        assert.equal(a.state().changed, undefined);
        await assert.rejects(a.refreshUser(), { kind: "auth" });
        assert.equal(a.calls.length, 1);
    });

    test(kind + " rejects missing, blank or oversized confirmation passwords before sending", async () => {
        const a = await fixture();
        for (const value of [undefined, "   ", "x".repeat(73), "\u20ac".repeat(25)]) {
            await assert.rejects(a[method]({ ...draft, currentPassword: value }), { kind: "validation" });
        }
        assert.equal(a.calls.length, 0);
    });

    test(kind + " late success cannot terminate a replacement session", async () => {
        const pending = Promise.withResolvers();
        const a = await fixture(() => pending.promise);
        const write = a[method](draft);
        a.logout();
        const other = { ...user, id: "b".repeat(24), email: "b@example.invalid" };
        await a.login(other);
        pending.resolve(Response.json(response));
        await assert.rejects(write, { kind: "cancelled" });
        assert.deepEqual(a.state().user, other);
        assert.equal(a.state().changed, undefined);
    });
}

test("invalid and unchanged normalized emails are rejected", async () => {
    const a = await fixture();
    for (const value of ["", "a@b", "a b@example.invalid", " A@EXAMPLE.invalid "]) {
        await assert.rejects(a.changeEmail({ ...email, email: value }), { kind: "validation" });
    }
    assert.equal(a.calls.length, 0);
});

test("password minimum, reuse, mismatch and UTF-8 boundaries match backend", () => {
    for (const value of ["", "        ", "1234567", currentPassword, "\u20ac".repeat(24) + "x"]) {
        assert.ok(validateChange("password", { ...password, newPassword: value, confirmPassword: value }).newPassword);
    }
    for (const value of ["12345678", "\u20ac".repeat(24), "x".repeat(72)]) {
        assert.deepEqual(validateChange("password", { ...password, newPassword: value, confirmPassword: value }), {});
    }
    assert.ok(validateChange("password", { ...password, confirmPassword: "different" }).confirmPassword);
});

for (const [status, message, clears, field] of [
    [400, "Current password is incorrect", false, "currentPassword"],
    [401, "Invalid authentication token", true],
    [403, "Your account has been deactivated", true],
    [403, "Forbidden", false, "form"],
    [404, "User not found", false, "form"],
    [409, "Email already registered", false, "email"],
    [409, "Conflict", false, "form"],
    [429, "Rate limited", false, "form"],
    [500, "private detail", false, "form"],
]) {
    test(status + " " + message, async () => {
        const a = await fixture(() => Response.json({ success: false, message }, { status, headers: { "Retry-After": "30" } }));
        await assert.rejects(a.changeEmail(email), error => {
            assert.equal(error.status, status);
            if (field) assert.ok(changeError(error)[field]);
            if (status === 429) assert.match(changeError(error).form, /30 seconds/);
            assert.doesNotMatch(JSON.stringify(changeError(error)), /private detail/);
            return true;
        });
        assert.equal(a.state().user === null, clears);
        assert.equal(a.state().changed, undefined);
        assert.equal(a.calls.length, 1);
    });
}

test("unexpected success bodies cannot signal a completed change", async () => {
    for (const data of [{ success: true }, { ...updated, requiresLogin: false }, { ...updated, user }]) {
        const a = await fixture(() => Response.json(data));
        await assert.rejects(a.changeEmail(email), { kind: "response" });
        await assert.rejects(a.changePassword(password), { kind: "response" });
        assert.deepEqual(a.state().user, user);
    }
});

for (const status of [200, 401]) {
    test("uncertain password change followed by manual profile check " + status, async () => {
        const a = await fixture(({ method }) => {
            if (method === "PUT") throw new TypeError("Connection lost after submission");
            return status === 200 ? Response.json({ success: true, user: { ...user, isActive: true } })
                : Response.json({ success: false }, { status });
        });
        await assert.rejects(a.changePassword(password), { kind: "network" });
        assert.deepEqual(a.state().user, user);
        assert.equal(a.calls.length, 1);
        if (status === 200) await a.refreshUser();
        else await assert.rejects(a.refreshUser(), { status });
        assert.deepEqual(a.calls.map(call => call.method), ["PUT", "GET"]);
        assert.equal(a.state().status, status === 200 ? "authenticated" : "guest");
        assert.equal(a.state().changed, undefined);
    });
}

test("a delayed rejected change cannot release another account's submission lock", async () => {
    const old = Promise.withResolvers();
    const current = Promise.withResolvers();
    let first = true;
    const a = await fixture(() => first ? old.promise : current.promise);
    const previous = a.changeEmail(email);
    a.logout();
    await a.login({ ...user, id: "b".repeat(24), email: "b@example.invalid" });
    first = false;
    const save = a.changePassword(password);
    old.resolve(Response.json({ success: false }, { status: 401 }));
    await assert.rejects(previous, { kind: "cancelled" });
    assert.equal(a.state().changing, "password");
    await assert.rejects(a.changeEmail(email), { kind: "busy" });
    current.resolve(ok());
    await save;
    assert.equal(a.state().changed, "password");
    assert.equal(a.calls.length, 2);
});

test("both mutations and profile edits share the submission lock", async () => {
    const a = await fixture();
    const first = a.changePassword(password);
    const blocked = [a.changePassword(password), a.changeEmail(email), a.updateProfile(user), a.refreshUser()];
    await Promise.all(blocked.map(job => assert.rejects(job, { kind: "busy" })));
    await first;
    assert.equal(a.calls.length, 1);
});

for (const kind of ["network", "cancelled", "timeout"]) {
    test(kind + " reports uncertainty without a retry", async t => {
        if (kind === "timeout") t.mock.timers.enable({ apis: ["setTimeout"] });
        const a = await fixture(({ signal }) => {
            if (kind === "timeout") return new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason)));
            if (kind === "cancelled") throw new DOMException("Cancelled", "AbortError");
            throw new TypeError("private detail");
        });
        const job = a.changePassword(password);
        if (kind === "timeout") t.mock.timers.tick(16000);
        await assert.rejects(job, error => {
            assert.equal(error.kind, kind);
            assert.match(changeError(error).form, /may have taken effect/);
            return true;
        });
        assert.equal(a.calls.length, 1);
        assert.deepEqual(a.state().user, user);
    });
}

test("credential changes never access persistent guest or session storage", async t => {
    for (const key of ["localStorage", "sessionStorage"]) {
        const original = Object.getOwnPropertyDescriptor(globalThis, key);
        const read = t.mock.fn(() => ({}));
        Object.defineProperty(globalThis, key, { configurable: true, get: read });
        t.after(() => {
            if (original) Object.defineProperty(globalThis, key, original);
            else delete globalThis[key];
            assert.equal(read.mock.callCount(), 0);
        });
    }
    const a = await fixture();
    await a.changePassword(password);
    const b = await fixture(() => Response.json(updated));
    await b.changeEmail(email);
});
