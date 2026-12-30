import test from "node:test";
import assert from "node:assert/strict";
import { loginDestination, routeDecision, safeReturnTo } from "../src/utils/authRoutes.js";
import { createAuthSession } from "../src/utils/authSession.js";
import { createApiConfig } from "../src/config/api.js";

const guest = { isAuthenticated: false, isLoading: false };
const member = { isAuthenticated: true, isLoading: false };

test("public browsing remains available for guests, members and pending sessions", () => {
    for (const state of [guest, member, { ...guest, isLoading: true }]) {
        assert.equal(routeDecision("public", state), "allow");
    }
});

test("protected content requires an established account", () => {
    assert.equal(routeDecision("account", guest), "login");
    assert.equal(routeDecision("account", member), "allow");
});

test("initial loading waits while established refresh retains account access", () => {
    assert.equal(routeDecision("account", { ...guest, isLoading: true }), "wait");
    assert.equal(routeDecision("account", { ...member, isLoading: true }), "allow");
});

test("guest pages retain pending login and redirect authenticated users", () => {
    assert.equal(routeDecision("guest", guest), "allow");
    assert.equal(routeDecision("guest", { ...guest, isLoading: true }), "allow");
    assert.equal(routeDecision("guest", member), "redirect");
});

test("login preserves the profile anchor without copying query values", () => {
    const location = { pathname: "/profile", hash: "#account", search: "?email=private" };
    assert.equal(loginDestination(location, "/profile"), "/profile#account");
    assert.equal(loginDestination({ ...location, hash: "#untrusted" }, "/profile"), "/profile");
    assert.equal(safeReturnTo("/profile#account"), "/profile#account");
    assert.equal(safeReturnTo("/profile"), "/profile");
});

for (const [kind, inputs] of Object.entries({
    missing: [undefined, null, ""],
    malformed: [false, {}, ["/profile"], " profile", "/profile\n", "/profile/../profile", "/unknown"],
    external: ["https://example.invalid", "//example.invalid", "/\\example.invalid", "javascript:void(0)"],
    encoded: ["%2Fprofile", "/%2fexample.invalid", "/%252fexample.invalid", "/profile%3Fkey"],
    loop: ["/login", "/signup", "/LOGIN", "/login?returnTo=/profile"],
    sensitive: ["/profile?token=fixture", "/profile#account?email=fixture", "/profile#private"],
})) {
    test(kind + " destination falls back to home", () => {
        for (const value of inputs) assert.equal(safeReturnTo(value), "/");
    });
}

test("an old profile render cannot override logout navigation to home", () => {
    assert.equal(loginDestination({ pathname: "/profile" }, "/"), null);
});

test("logout, account switch and confirmed invalidation remove access without touching guest data", async (t) => {
    const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    const readStorage = t.mock.fn(() => ({}));
    Object.defineProperty(globalThis, "localStorage", { configurable: true, get: readStorage });
    t.after(() => {
        if (original) Object.defineProperty(globalThis, "localStorage", original);
        else delete globalThis.localStorage;
    });
    const store = createAuthSession({
        getConfig: () => createApiConfig("https://fixture.invalid/api"),
        fetchImpl: async () => Response.json({ success: false }, { status: 401 }),
    });
    const decide = () => routeDecision("account", { isAuthenticated: !!store.getSnapshot().user });
    const signIn = (letter) => store.actions.establishSession(() => ({
        success: true, token: "mock.session.fixture",
        user: { id: letter.repeat(24), email: letter + "@example.invalid", name: letter, avatar: "", role: "user" },
    }));
    await signIn("a");
    assert.equal(decide(), "allow");
    store.actions.logout();
    assert.equal(decide(), "login");
    await signIn("b");
    assert.equal(store.getSnapshot().user.name, "b");
    assert.equal(decide(), "allow");
    await assert.rejects(store.actions.refreshUser(), { status: 401 });
    assert.equal(decide(), "login");
    assert.equal(store.getSnapshot().user, null);
    assert.equal(readStorage.mock.callCount(), 0);
});
