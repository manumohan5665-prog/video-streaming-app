import test from "node:test";
import assert from "node:assert/strict";
import { createAuthSession } from "../src/utils/authSession.js";
import { createApiConfig } from "../src/config/api.js";

const user = { id: "a".repeat(24), name: "Alpha", email: "a@example.invalid", avatar: "", role: "user" };
const edit = { name: "Beta", avatar: "" };
const account = (data = user) => ({ success: true, token: "mock.session.fixture", user: data });
const ok = changes => Response.json({ success: true, user: { ...user, ...changes } });

async function fixture(reply) {
    const calls = [];
    const store = createAuthSession({
        getConfig: () => createApiConfig("https://fixture.invalid/api"),
        fetchImpl(url, options) {
            calls.push({ url, ...options });
            return reply(options);
        },
    });
    await store.actions.establishSession(() => account());
    return { ...store.actions, state: store.getSnapshot, calls };
}

test("profile PUT sends only changed fields and publishes the validated result", async () => {
    const a = await fixture(() => ok(edit));
    await a.updateProfile({ ...user, name: " Beta ", email: "ignored", password: "ignored", role: "admin" });
    const [call] = a.calls;
    assert.equal(call.method, "PUT");
    assert.equal(call.url, "https://fixture.invalid/api/auth/profile");
    assert.ok(call.headers.has("Authorization"));
    assert.deepEqual(JSON.parse(call.body), { name: "Beta" });
    assert.deepEqual(a.state().user, { ...user, ...edit });
});

test("unchanged and invalid drafts never send a request", async () => {
    const a = await fixture();
    await a.updateProfile(user);
    for (const name of [" ", "x", "a".repeat(51)]) {
        await assert.rejects(a.updateProfile({ ...user, name }), { kind: "validation" });
    }
    for (const avatar of ["http://example.invalid", "https://a:b@example.invalid", "data:x", "https://", "https://x/" + "a".repeat(2048)]) {
        await assert.rejects(a.updateProfile({ ...user, avatar }), { kind: "validation" });
    }
    assert.equal(a.calls.length, 0);
});

test("avatar can be set and cleared independently", async () => {
    const a = await fixture(options => ok(JSON.parse(options.body)));
    const avatar = "https://example.invalid/image";
    await a.updateProfile({ ...user, avatar });
    assert.equal(a.state().user.avatar, avatar);
    await a.updateProfile(user);
    assert.deepEqual(JSON.parse(a.calls[1].body), { avatar: "" });
});

test("mismatched identities, unexpected credentials and incorrect results are rejected", async () => {
    for (const data of [
        { user: { ...user, ...edit, id: "b".repeat(24) } },
        { user: { ...user, ...edit, email: "b@example.invalid" } },
        { token: "unexpected" }, { requiresLogin: true }, { user },
    ]) {
        const a = await fixture(() => Response.json({ success: true, user: { ...user, ...edit }, ...data }));
        await assert.rejects(a.updateProfile(edit), { kind: "response" });
        assert.deepEqual(a.state().user, user);
    }
});

test("conflicts, rate limits, ordinary denials and server errors preserve the account", async () => {
    for (const status of [400, 403, 409, 429, 500]) {
        const a = await fixture(() => Response.json({ success: false }, { status }));
        await assert.rejects(a.updateProfile(edit), { status });
        assert.deepEqual(a.state().user, user);
        assert.equal(a.state().status, "authenticated");
    }
});

test("invalidated saves clear the session and block guest edits", async () => {
    for (const status of [401, 403]) {
        const a = await fixture(() => Response.json({ success: false, message: "Your account has been deactivated" }, { status }));
        await assert.rejects(a.updateProfile(edit), { status });
        assert.equal(a.state().user, null);
        await assert.rejects(a.updateProfile(edit), { kind: "auth" });
        assert.equal(a.calls.length, 1);
    }
});

test("outstanding saves prevent duplicate writes and competing reads", async () => {
    const a = await fixture(() => ok(edit));
    const save = a.updateProfile(edit);
    assert.equal(a.refreshUser(), save);
    await assert.rejects(a.updateProfile(edit), { kind: "busy" });
    await save;
    assert.equal(a.calls.length, 1);
});

test("a pending profile refresh prevents a competing write", async () => {
    const a = await fixture(() => ok({ isActive: true }));
    const read = a.refreshUser();
    await assert.rejects(a.updateProfile(edit), { kind: "busy" });
    await read;
    assert.equal(a.calls.length, 1);
});

test("late save cannot restore a logged-out account or replace another user", async () => {
    const pending = Promise.withResolvers();
    const a = await fixture(() => pending.promise);
    const save = a.updateProfile(edit);
    a.logout();
    const next = { ...user, id: "b".repeat(24), email: "b@example.invalid", name: "Other" };
    await a.establishSession(() => account(next));
    pending.resolve(ok(edit));
    await assert.rejects(save, { kind: "cancelled" });
    assert.deepEqual(a.state().user, next);
});
