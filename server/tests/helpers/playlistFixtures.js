const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const Playlist = require("../../models/Playlist");
const User = require("../../models/User");
const Video = require("../../models/Video");

const id = value => new mongoose.Types.ObjectId(value);
const stamp = new Date("2025-01-01");
const entry = video => ({ video, addedAt: stamp });

module.exports = async function fixtures(base) {
    // Raw inserts allow legacy shapes and avoid generating any real accounts.
    const users = ["owner", "other", "admin", "inactive", "quota", "control",
        ...Array.from({ length: 8 }, (_, i) => "fan" + i)];
    const accounts = users.map(name => ({
        _id: id(), name, email: name + "@example.invalid", tokenVersion: 1,
        role: name === "admin" ? "admin" : "user", isActive: name !== "inactive",
    }));
    await User.collection.insertMany(accounts);
    const uid = name => accounts.find(account => account.name === name)._id;
    const sign = (name, version = 1, lifetime = 3600) => jwt.sign(
        { id: String(uid(name)), tokenVersion: version }, process.env.JWT_SECRET,
        { expiresIn: lifetime, algorithm: "HS256" }
    );
    const tokens = new Map(users.map(name => [name, sign(name)]));
    tokens.set("expired", sign("owner", 1, -60));
    tokens.set("stale", sign("owner", 0));
    tokens.set("invalid", "invalid");

    const videos = Array.from({ length: 110 }, (_, i) => ({
        _id: id(), title: "Video " + i, thumbnail: "https://example.invalid/" + i,
        likes: 0, views: 0, isPublished: i !== 109, addedBy: uid("admin"),
        __v: 0, internal: "hidden", createdAt: stamp, updatedAt: stamp,
    }));
    await Video.collection.insertMany(videos);
    const ids = videos.map(video => video._id);

    async function playlist(name = "owner", items = [], overrides = {}) {
        const doc = {
            _id: id(), user: uid(name), name: "Demo", description: "", visibility: "private",
            videos: items.map(entry), __v: 0, createdAt: stamp, updatedAt: stamp, ...overrides,
        };
        await Playlist.collection.insertOne(doc);
        return doc;
    }

    async function request(method, path, actor, body, type = "application/json") {
        const headers = {};
        if (actor) {
            assert.ok(tokens.has(actor), "Unknown fixture account");
            headers.authorization = "Bearer " + tokens.get(actor);
        }
        if (body !== undefined) headers["content-type"] = type;
        const response = await fetch(base + "/api/" + path, {
            method, headers, redirect: "error", signal: AbortSignal.timeout(15000),
            body: typeof body === "string" ? body : JSON.stringify(body),
        });
        const adminVideoWrite = (method === "POST" && path === "videos") ||
            (["PUT", "DELETE"].includes(method) && /^videos\/[^/]+$/.test(path));
        const interaction = path.startsWith("users/me/") ||
            /^videos\/[^/]+\/(like|favorite|history|watch-later|interactions)(\?|$)/.test(path);
        if (path.startsWith("playlists") || path.startsWith("admin/videos") || adminVideoWrite || interaction) {
            assert.equal(response.headers.get("cache-control"), "private, no-store");
        }
        const data = await response.json();
        assert.equal(data.success, response.ok);
        return { status: response.status, data };
    }

    const read = p => Playlist.collection.findOne({ _id: p._id });
    const mutate = (method, p, video, actor = "owner") =>
        request(method, "playlists/" + p._id + "/videos/" + video, actor);
    const add = (p, video, actor) => mutate("POST", p, video, actor);
    const remove = (p, video, actor) => mutate("DELETE", p, video, actor);
    const snapshot = async () => Promise.all(Object.values(mongoose.models).map(async model => {
        const rows = await model.collection.find({}).sort({ _id: 1 }).toArray();
        return mongoose.mongo.BSON.serialize({ rows });
    }));
    return { request, playlist, read, uid, ids, videos, add, remove, snapshot, id, entry };
};
