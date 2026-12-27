const assert = require("node:assert/strict");

const baseUrl = "http://localhost:5000";

const token = process.env.TEST_USER_TOKEN;
const videoId = process.env.TEST_VIDEO_ID;

if (!token || !videoId) {
    console.error(
        "TEST_USER_TOKEN and TEST_VIDEO_ID are required."
    );

    process.exit(1);
}

const request = async (method, path) => {
    const response = await fetch(
        `${baseUrl}${path}`,
        {
            method,
            headers: {
                Authorization: `Bearer ${token}`,
            },
        }
    );

    return {
        status: response.status,
        data: await response.json(),
    };
};

const runConcurrent = async (method, path, count) => {
    return Promise.all(
        Array.from(
            { length: count },
            () => request(method, path)
        )
    );
};

const testConcurrency = async () => {
    const videoPath = `/api/videos/${videoId}`;

    try {
        const initial = await request(
            "GET",
            `${videoPath}/interactions`
        );

        assert.equal(initial.status, 200);

        const state = initial.data.interactions;

        assert.equal(state.isLiked, false);
        assert.equal(state.isFavorite, false);
        assert.equal(state.isWatchLater, false);
        assert.equal(state.hasWatched, false);

        const originalVideo = await request(
            "GET",
            videoPath
        );

        assert.equal(originalVideo.status, 200);

        const originalLikes =
            originalVideo.data.video.likes;

        console.log("Starting concurrency tests...\n");

        // Concurrent likes
        const likes = await runConcurrent(
            "POST",
            `${videoPath}/like`,
            5
        );

        assert.ok(
            likes.every(
                (r) => [200, 201].includes(r.status)
            )
        );

        const likedVideo = await request(
            "GET",
            videoPath
        );

        assert.equal(likedVideo.status, 200);

        assert.equal(
            likedVideo.data.video.likes,
            originalLikes + 1
        );

        console.log("PASS: Concurrent likes");

        // Concurrent favorites
        const favorites = await runConcurrent(
            "POST",
            `${videoPath}/favorite`,
            5
        );

        assert.ok(
            favorites.every(
                (r) => [200, 201].includes(r.status)
            )
        );

        console.log("PASS: Concurrent favorites");

        // Concurrent Watch Later requests
        const watchLater = await runConcurrent(
            "POST",
            `${videoPath}/watch-later`,
            5
        );

        assert.ok(
            watchLater.every(
                (r) => [200, 201].includes(r.status)
            )
        );

        console.log("PASS: Concurrent Watch Later");

        // Concurrent history requests
        const history = await runConcurrent(
            "POST",
            `${videoPath}/history`,
            5
        );

        assert.ok(
            history.every((r) => r.status === 200)
        );

        const combined = await request(
            "GET",
            `${videoPath}/interactions`
        );

        assert.equal(combined.status, 200);

        assert.equal(
            combined.data.interactions.isLiked,
            true
        );

        assert.equal(
            combined.data.interactions.isFavorite,
            true
        );

        assert.equal(
            combined.data.interactions.isWatchLater,
            true
        );

        assert.equal(
            combined.data.interactions.hasWatched,
            true
        );

        assert.equal(
            combined.data.interactions.watchCount,
            5
        );

        console.log("PASS: Atomic watch count");
        console.log("PASS: Combined interaction status");

        // Concurrent unlikes
        const unlikes = await runConcurrent(
            "DELETE",
            `${videoPath}/like`,
            5
        );

        assert.ok(
            unlikes.every((r) => r.status === 200)
        );

        const finalVideo = await request(
            "GET",
            videoPath
        );

        assert.equal(finalVideo.status, 200);

        assert.equal(
            finalVideo.data.video.likes,
            originalLikes
        );

        console.log("PASS: Concurrent unlikes");

        console.log(
            "\nALL CONCURRENCY TESTS PASSED!"
        );

    } catch (error) {
        console.error(
            "\nCONCURRENCY TEST FAILED:",
            error.message
        );

        process.exitCode = 1;
    }
};

testConcurrency();