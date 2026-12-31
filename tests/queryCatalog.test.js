import test from "node:test";
import assert from "node:assert/strict";
import { setImmediate as flush } from "node:timers/promises";
import { createApiConfig } from "../src/config/api.js";
import { createAuthSession } from "../src/utils/authSession.js";
import { listVideos, recordVideoView } from "../src/api/videoService.js";
import { createRead, queryKey } from "../src/utils/query.js";

test("catalog reads use the Step 10.2 service and reject accidental view dispatch", async () => {
    const calls = [];
    const { actions } = createAuthSession({
        getConfig: () => createApiConfig("https://fixture.invalid/api"),
        fetchImpl(url, options) {
            calls.push({ url, ...options });
            return Response.json({
                success: true, count: 0, videos: [],
                pagination: { currentPage: 1, limit: 12, totalVideos: 0, totalPages: 0, hasNextPage: false, hasPrevPage: false },
            });
        },
    });
    const read = createRead(listVideos, actions.request, queryKey({ search: "A + B" }), null, "public");
    const write = createRead(recordVideoView, actions.request, queryKey("a".repeat(24)), null, "public");
    const closeRead = read.subscribe(() => {});
    const closeWrite = write.subscribe(() => {});
    await flush();
    assert.deepEqual(read.getSnapshot().data.videos, []);
    assert.equal(write.getSnapshot().status, "error");
    assert.equal(calls.length, 1);
    assert.equal(calls[0].method, "GET");
    assert.equal(new URL(calls[0].url).searchParams.get("search"), "A + B");
    assert.equal(calls[0].headers.has("Authorization"), false);
    closeRead();
    closeWrite();
});
