import test from "node:test";
import assert from "node:assert/strict";
import { getInteractions, setInteraction, statusLoader } from "../src/api/interactionService.js";

const id = "a".repeat(24);
const other = "b".repeat(24);
const session = () => new AbortController().signal;
const status = {
    success: true,
    interactions: { isLiked: true, isFavorite: false, isWatchLater: true, watchCount: 4 },
};
const liked = { success: true, liked: true, likes: 1 };

test("status requires authentication and exposes only the three validated flags", async () => {
    const signal = session();
    const flags = await getInteractions(async (path, options) => {
        assert.equal(path, "videos/" + id + "/interactions");
        assert.deepEqual(options, { auth: "required", signal });
        return status;
    }, id, signal);
    assert.deepEqual(flags, { like: true, favorite: false, watchLater: true });
    await assert.rejects(getInteractions(async () => ({ success: true, interactions: {} }), id, signal),
        { kind: "response" });
    await assert.rejects(getInteractions(assert.fail, 1, signal));
});

for (const [action, suffix, field] of [
    ["like", "like", "liked"], ["favorite", "favorite", "isFavorite"], ["watchLater", "watch-later", "isWatchLater"],
]) {
    test(action + " adds and removes with explicit bodyless requests and confirmed state", async () => {
        const scope = session();
        for (const enabled of [true, false]) {
            const result = await setInteraction(async (path, options) => {
                assert.equal(path, "videos/" + id + "/" + suffix);
                assert.deepEqual(options, { method: enabled ? "POST" : "DELETE", auth: "required", signal: scope });
                return { success: true, [field]: enabled, likes: Number(enabled) };
            }, scope, id, action, enabled);
            assert.equal(result, enabled);
            await assert.rejects(setInteraction(async () => ({ success: true, [field]: !enabled, likes: 1 }),
                scope, id, action, enabled), { kind: "response" });
        }
    });
}

test("double clicks coalesce independently per session, video and action", async () => {
    const a = session();
    const b = session();
    let calls = 0;
    const request = async () => { calls++; return { ...liked, isFavorite: true }; };
    const first = setInteraction(request, a, id, "like", true);
    assert.equal(first, setInteraction(request, a, id, "like", true));
    await Promise.all([first, setInteraction(request, b, id, "like", true),
        setInteraction(request, a, other, "like", true), setInteraction(request, a, id, "favorite", true)]);
    assert.equal(calls, 4);
});

test("an aborted account cannot publish a delayed result or send queued writes", async () => {
    const account = new AbortController();
    const pending = Promise.withResolvers();
    const late = setInteraction(() => pending.promise, account.signal, id, "like", true);
    await Promise.resolve();
    const queued = setInteraction(assert.fail, account.signal, other, "like", true);
    account.abort();
    pending.resolve(liked);
    await Promise.all([late, queued].map(job => assert.rejects(job, { name: "AbortError" })));
    assert.equal(await setInteraction(async () => liked, session(), id, "like", true), true);
});

test("a remount waits for writes before reading after conflicts, timeouts and publication changes", async () => {
    for (const failure of [{ status: 409 }, { kind: "timeout" }, { status: 404 }]) {
        const scope = session();
        const pending = Promise.withResolvers();
        let writes = 0;
        let reads = 0;
        const job = setInteraction(() => { writes++; return pending.promise; }, scope, id, "like", true);
        const read = statusLoader(scope)(async () => {
            reads++;
            if (failure.status === 404) throw failure;
            return status;
        }, id, session());
        await Promise.resolve();
        assert.equal(reads, 0);
        pending.reject(failure);
        await assert.rejects(job, failure);
        if (failure.status === 404) await assert.rejects(read, failure);
        else assert.equal((await read).like, true);
        assert.equal(writes, 1);
        assert.equal(reads, 1);
    }
});
