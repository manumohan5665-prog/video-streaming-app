import test from "node:test";
import assert from "node:assert/strict";
import { setImmediate as flush } from "node:timers/promises";
import { createAuthSession } from "../src/utils/authSession.js";
import { createRead, queryKey } from "../src/utils/query.js";

const unexpected = () => assert.fail("Unexpected request");
const login = (store, letter) => store.actions.establishSession(() => ({
    success: true, token: "mock.session.fixture",
    user: { id: letter.repeat(24), name: letter, email: letter + "@example.invalid", avatar: "", role: "user" },
}));

test("equivalent flat filters share a key while pages, searches and IDs differ", () => {
    assert.equal(queryKey({ sort: "latest", page: 1 }), queryKey({ page: 1, sort: "latest", search: undefined }));
    assert.notEqual(queryKey({ page: 1 }), queryKey({ page: 2 }));
    assert.notEqual(queryKey({ search: "x" }), queryKey("x"));
    for (const value of [[], null, { page: NaN }, { nested: {} }]) assert.throws(() => queryKey(value));
});

test("disabled, unmounted and StrictMode-discarded reads send no requests", async () => {
    let calls = 0;
    const load = () => ++calls;
    const idle = createRead(load, unexpected, null, null, "required");
    idle.subscribe(unexpected)();
    assert.equal(idle.getSnapshot().status, "idle");
    const read = createRead(load, unexpected, queryKey({}), null, "public");
    read.subscribe(unexpected)();
    await flush();
    assert.equal(calls, 0);
    const cancel = read.subscribe(() => {});
    await flush();
    assert.equal(calls, 1);
    assert.equal(read.getSnapshot().data, 1);
    cancel();
});

test("superseded reads cannot publish late success or failure", async () => {
    for (const fail of [false, true]) {
        const pending = Promise.withResolvers();
        const events = [];
        let signal;
        const load = (request, key, current) => {
            signal = current;
            return pending.promise;
        };
        const old = createRead(load, unexpected, queryKey("old"), null, "public");
        const stop = old.subscribe(() => events.push("old"));
        await flush();
        stop();
        assert.ok(signal.aborted);
        const current = createRead(() => "fresh", unexpected, queryKey("new"), null, "public");
        const close = current.subscribe(() => events.push(current.getSnapshot().data));
        if (fail) pending.reject(Error("late"));
        else pending.resolve("stale");
        await flush();
        assert.deepEqual(events, ["fresh"]);
        close();
    }
});

test("failed reads recover only on manual retry and concurrent retries are ignored", async () => {
    let calls = 0;
    const load = () => {
        if (++calls === 1) throw Error("offline");
        return [];
    };
    const read = createRead(load, unexpected, queryKey({}), null, "public");
    const close = read.subscribe(() => {});
    await flush();
    assert.equal(read.getSnapshot().status, "error");
    assert.equal(calls, 1);
    read.retry();
    read.retry();
    assert.equal(read.getSnapshot().status, "loading");
    await flush();
    assert.deepEqual(read.getSnapshot(), { status: "success", data: [], error: null });
    close();
    read.retry();
    await flush();
    assert.equal(calls, 2);
});

test("read helpers block writes and mismatched auth modes", async () => {
    for (const options of [{ method: "POST" }, { auth: "required" }]) {
        const read = createRead(request => request("videos", options), unexpected, queryKey({}), null, "public");
        const close = read.subscribe(() => {});
        await flush();
        assert.ok(read.getSnapshot().error instanceof TypeError);
        close();
    }
});

test("session cancellation covers same-account relogin, account switch and logout", async () => {
    const store = createAuthSession({ fetchImpl: unexpected });
    await login(store, "a");
    for (const letter of ["a", "b", null]) {
        const scope = store.getSessionSignal();
        const pending = Promise.withResolvers();
        let calls = 0;
        const request = (path, options) => {
            assert.equal(options.auth, "required");
            calls++;
            return pending.promise;
        };
        const read = createRead(send => send("users/me/likes"), request, queryKey({}), scope, "required");
        const close = read.subscribe(unexpected);
        await flush();
        if (letter) await login(store, letter);
        else store.actions.logout();
        assert.ok(scope.aborted);
        assert.notEqual(scope, store.getSessionSignal());
        pending.resolve("old account");
        await flush();
        assert.equal(read.getSnapshot().data, null);
        assert.equal(calls, 1);
        close();
    }
});

test("guest optional reads are invalidated on login while public results survive", async () => {
    const store = createAuthSession({ fetchImpl: unexpected });
    const pending = Promise.withResolvers();
    const optional = createRead(() => pending.promise, unexpected, queryKey({}), store.getSessionSignal(), "optional");
    const catalog = createRead(() => pending.promise, unexpected, queryKey({}), null, "public");
    const close = optional.subscribe(unexpected);
    const stop = catalog.subscribe(() => {});
    await flush();
    await login(store, "a");
    pending.resolve("public result");
    await flush();
    assert.equal(optional.getSnapshot().data, null);
    assert.equal(catalog.getSnapshot().data, "public result");
    close();
    stop();
});
