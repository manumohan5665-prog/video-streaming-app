const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const { localSuite } = require("./playlistTestSetup");
const fixtures = require("./playlistFixtures");

const actions = ["like", "favorite", "watch-later", "history"];
const collections = ["likes", "favorites", "watch-later", "history"];
const models = ["Like", "Favorite", "WatchLater", "WatchHistory"];
const video = (id, action = "interactions") => "videos/" + id + "/" + action;
const me = key => "users/me/" + key;

function interactionSuite() {
    const ctx = localSuite({ application: true, setup: async context => {
        assert.match(context.base, /^http:\/\/127\.0\.0\.1:\d+$/);
        Object.assign(context, await fixtures(context.base));
        assert.equal((await context.snapshot()).length, 7);
    } });
    async function api(method, path, actor, status, body) {
        const result = await ctx.request(method, path, actor, body);
        assert.equal(result.status, status, method + " " + path + " returned " + result.status);
        if (status >= 400) {
            assert.deepEqual(Object.keys(result.data).sort(), ["message", "success"]);
            assert.equal(typeof result.data.message, "string");
        }
        return result.data;
    }
    async function unchanged(work) {
        const before = await ctx.snapshot();
        await work();
        assert.deepEqual(await ctx.snapshot(), before);
    }
    const rows = (i, id, actor) => mongoose.model(models[i]).collection.find({
        video: id, ...(actor ? { user: ctx.uid(actor) } : {}),
    }).toArray();
    const raw = id => mongoose.model("Video").collection.findOne({ _id: id });
    const state = async (id, actor) => (await api("GET", video(id), actor, 200)).interactions;
    return { ctx, api, unchanged, rows, raw, state };
}

module.exports = { interactionSuite, actions, collections, models, video, me };
