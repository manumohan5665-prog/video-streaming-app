import test from "node:test";
import assert from "node:assert/strict";
import { dashboardFilters, verifyAdmin } from "../src/utils/adminDashboard.js";
import { loginDestination, safeReturnTo } from "../src/utils/authRoutes.js";
import { createRead, queryKey } from "../src/utils/query.js";

const id = "a".repeat(24);
const response = patch => ({
    success: true,
    user: { id, name: "Test Admin", email: "admin@example.invalid", avatar: "", role: "admin", isActive: true, ...patch },
});

test("admin entry checks the current account through the authenticated client", async () => {
    const signal = new AbortController().signal;
    assert.equal(await verifyAdmin(async (path, options) => {
        assert.equal(path, "auth/me");
        assert.deepEqual(options, { auth: "required", signal });
        return response();
    }, id, signal), true);
    assert.equal(await verifyAdmin(async () => response({ role: "user" }), id, signal), false);
});

test("a mismatched, inactive or malformed account cannot grant dashboard access", async () => {
    for (const patch of [{ id: "b".repeat(24) }, { isActive: false }, { role: "superadmin" }, { isActive: undefined }]) {
        await assert.rejects(verifyAdmin(async () => response(patch), id));
    }
});

test("authorization failures never downgrade to guest or retry automatically", async () => {
    for (const status of [401, 403, 429, 500]) {
        let calls = 0;
        await assert.rejects(verifyAdmin(async () => { calls++; throw { status }; }, id), { status });
        assert.equal(calls, 1);
    }
});

test("a late role check cannot unlock a new session", async () => {
    const scope = new AbortController();
    const pending = Promise.withResolvers();
    const query = createRead(verifyAdmin, () => pending.promise, queryKey(id), scope.signal, "required");
    let notifications = 0;
    const stop = query.subscribe(() => notifications++);
    await Promise.resolve();
    scope.abort();
    pending.resolve(response());
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(notifications, 0);
    assert.equal(query.getSnapshot().data, null);
    stop();
});

test("only the exact admin path can be restored after login", () => {
    assert.equal(safeReturnTo("/admin"), "/admin");
    assert.equal(loginDestination({ pathname: "/admin", search: "?x=1", hash: "#ignored" }, "/admin"), "/admin");
    for (const path of ["/admin?token=fixture", "/admin#x", "//admin", "/admin/../profile", "/admin/users"]) {
        assert.equal(safeReturnTo(path), "/");
    }
});

test("dashboard search targets published videos and rejects unsupported feeds and invalid pages", () => {
    const filters = text => dashboardFilters(new URLSearchParams(text));
    assert.deepEqual(filters("feed=featured&page=2"), { feed: "featured", search: "", page: 2 });
    assert.deepEqual(filters("feed=trending&search=+A%2BB+"), { feed: "list", search: "A+B", page: 1 });
    assert.deepEqual(filters("feed=drafts&page=0"), { feed: "list", search: "", page: 1 });
    assert.equal(filters("feed=trending&page=2&page=3").page, 1);
});
