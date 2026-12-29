const { test, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const { randomBytes, createHash } = require("node:crypto");
const { setTimeout: delay } = require("node:timers/promises");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const User = require("../models/User");
const generateToken = require("../utils/generateToken");
const { localSuite } = require("./helpers/playlistTestSetup");
const ctx = localSuite({ application: true });

const secret = () => randomBytes(16).toString("hex");
const credentials = () => ({ name: "Example", email: secret() + "@example.invalid", password: secret() });
const snapshot = async (includeUsers = true) => {
    const digest = createHash("sha256");
    for (const model of Object.values(mongoose.models)) {
        if (!includeUsers && model === User) continue;
        const rows = await model.collection.find({}).sort({ _id: 1 }).toArray();
        digest.update(mongoose.mongo.BSON.serialize({ name: model.modelName, rows }));
    }
    return digest.digest("hex");
};

let unrelated;
beforeEach(async () => {
    unrelated = await snapshot(false);
    // A fresh counter per group, using the actual configured limits within each group.
    const { signupLimiter, loginLimiter, passwordLimiter } = require("../middleware/rateLimiter");
    for (const limiter of [signupLimiter, loginLimiter, passwordLimiter]) {
        await limiter.resetKey("127.0.0.1");
    }
});

afterEach(async () => {
    assert.equal(await snapshot(false), unrelated, "Auth changed a non-user collection");
});

async function api(route, status, body, authorization) {
    const method = route === "me" ? "GET" : ["profile", "change-password"].includes(route) ? "PUT" : "POST";
    const res = await fetch(ctx.base + "/api/auth/" + route, {
        method, redirect: "error", signal: AbortSignal.timeout(15000),
        headers: { "Content-Type": "application/json", ...(authorization ? { authorization } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body),
    });
    assert.equal(res.status, status, route + " status");
    assert.equal(res.headers.get("cache-control"), "private, no-store");
    const data = await res.json();
    assert.equal(data.success, res.ok);
    if (!res.ok) assert.deepEqual(Object.keys(data).sort(), ["message", "success"]);
    if (data.user) {
        const allowed = ["id", "name", "email", "role", "avatar", "createdAt", "updatedAt", "isActive"];
        assert.ok(Object.keys(data.user).every(key => allowed.includes(key)));
    }
    if (route !== "login" || !res.ok) assert.ok(!Object.hasOwn(data, "token"));
    for (const key of ["password", "currentPassword", "newPassword"]) {
        if (body?.[key]) assert.ok(!JSON.stringify(data).includes(body[key]), "Credential exposure");
    }
    return data;
}

async function rejected(...args) {
    const before = await snapshot();
    const data = await api(...args);
    assert.equal(await snapshot(), before);
    return data;
}

async function account() {
    const body = credentials();
    const user = await User.create(body);
    return { body, user, bearer: "Bearer " + generateToken(user.id, user.tokenVersion) };
}

test("registration normalizes fields, ignores privilege claims and stores a bcrypt hash", async () => {
    const body = credentials();
    const { user } = await api("signup", 201, {
        ...body, name: "  Example  ", email: " " + body.email.toUpperCase() + " ", role: "admin",
    });
    assert.equal(user.name, body.name);
    assert.equal(user.email, body.email);
    assert.equal(user.role, "user");
    const stored = await User.findById(user.id).select("+password");
    assert.equal(stored.role, "user");
    assert.equal(bcrypt.getRounds(stored.password), 12);
    assert.ok(await stored.comparePassword(body.password));
    await rejected("signup", 409, body);
    await rejected("signup", 400, { ...body, email: "invalid" });
    await rejected("signup", 400, { ...body, password: "short" });
    await rejected("signup", 400, { email: body.email });
    await rejected("signup", 429, credentials());
});

test("simultaneous registrations with the same normalized address create one account", async () => {
    const body = credentials();
    const results = await Promise.all([body.email, body.email.toUpperCase()].map(async email => {
        const res = await fetch(ctx.base + "/api/auth/signup", {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ...body, email }), signal: AbortSignal.timeout(15000),
        });
        const data = await res.json();
        assert.ok(!JSON.stringify(data).includes(body.password));
        return res.status;
    }));
    assert.deepEqual(results.sort(), [201, 409]);
    assert.equal(await User.countDocuments({ email: body.email }), 1);
});

test("login returns signed identity, rejects inactive and incorrect credentials and throttles failures", async () => {
    const { body, user } = await account();
    const login = await api("login", 200, { ...body, email: " " + body.email.toUpperCase() + " " });
    assert.equal(login.user.id, user.id);
    assert.equal(login.user.email, body.email);
    assert.equal(login.user.role, "user");
    const claims = jwt.verify(login.token, process.env.JWT_SECRET, { algorithms: ["HS256"] });
    assert.equal(claims.id, user.id);
    assert.equal(claims.tokenVersion, 0);
    assert.equal(claims.exp - claims.iat, 900);
    const wrong = await rejected("login", 401, { ...body, password: secret() });
    const absent = await rejected("login", 401, credentials());
    assert.equal(wrong.message, absent.message);
    await User.updateOne({ _id: user._id }, { $set: { isActive: false } });
    await rejected("login", 403, body);
    for (let n = 3; n < 10; n++) await rejected("login", 400, {});
    await rejected("login", 429, {});
    // Signup has its own independent counter.
    for (const [type, payload] of [["application/json", "{"], ["text/plain", JSON.stringify(credentials())]]) {
        const before = await snapshot();
        const response = await fetch(ctx.base + "/api/auth/signup", {
            method: "POST", headers: { "Content-Type": type }, body: payload,
            signal: AbortSignal.timeout(15000),
        });
        assert.equal(response.status, 400);
        assert.equal(response.headers.get("cache-control"), "private, no-store");
        assert.deepEqual(Object.keys(await response.json()).sort(), ["message", "success"]);
        assert.equal(await snapshot(), before);
    }
});

test("current profile is private, read-only and specific to the authenticated account", async () => {
    const first = await account();
    const second = await account();
    const before = await snapshot();
    for (const { user, bearer } of [first, second]) {
        const result = await api("me", 200, undefined, bearer);
        assert.equal(result.user.id, user.id);
        assert.equal(result.user.email, user.email);
    }
    const expired = jwt.sign({ id: first.user.id, tokenVersion: 0 }, process.env.JWT_SECRET, { expiresIn: -1 });
    for (const header of [undefined, "Basic invalid", "Bearer invalid", "Bearer " + expired,
        "Bearer " + generateToken(first.user.id, 3), "Bearer " + generateToken(new mongoose.Types.ObjectId(), 0)]) {
        await api("me", 401, undefined, header);
    }
    assert.equal(await snapshot(), before);
    await User.updateOne({ _id: first.user._id }, { $set: { isActive: false } });
    await rejected("me", 403, undefined, first.bearer);
});

test("confirmed email change revokes both sessions and preserves other profile fields", async () => {
    const { user, bearer: previous, body: initial } = await account();
    await delay(1050);
    const second = "Bearer " + (await api("login", 200, initial)).token;
    assert.ok(previous !== second);
    const other = await account();
    const original = await User.collection.findOne({ _id: user._id });
    const untouched = await User.collection.findOne({ _id: other.user._id });
    const email = credentials().email;
    const avatar = "https://example.invalid/avatar";
    await api("profile", 200, { name: "  Renamed " }, previous);
    const before = await snapshot();
    const same = await api("profile", 200, { email: " " + initial.email.toUpperCase() + " " }, previous);
    assert.equal(same.requiresLogin, undefined);
    assert.equal(await snapshot(), before);
    const result = await api("profile", 200, {
        email: " " + email.toUpperCase() + " ", currentPassword: initial.password,
    }, previous);
    assert.equal(result.requiresLogin, true);
    assert.equal(result.user.email, email);
    assert.equal(result.user.name, "Renamed");
    assert.equal(result.user.avatar, original.avatar);
    for (const session of [previous, second]) {
        await rejected("me", 401, undefined, session);
        await rejected("profile", 401, { name: "Denied" }, session);
    }
    await rejected("login", 401, initial);
    const login = await api("login", 200, { email, password: initial.password });
    assert.equal(login.user.id, user.id);
    const bearer = "Bearer " + login.token;
    assert.equal((await api("me", 200, undefined, bearer)).user.email, email);
    assert.equal((await api("profile", 200, { avatar }, bearer)).user.avatar, avatar);
    await rejected("profile", 409, {
        name: "Must not persist", email: other.body.email.toUpperCase(), currentPassword: initial.password,
    }, bearer);
    await rejected("profile", 401, { name: "Denied" });
    for (const body of [{}, { name: "X" }, { email: "bad" }, { avatar: "http://example.invalid" },
        { name: "Change", role: "admin" }, { password: secret() }, { name: "Change", id: other.user.id }]) {
        await rejected("profile", 400, body, bearer);
    }
    const saved = await User.collection.findOne({ _id: user._id });
    assert.equal(saved.tokenVersion, original.tokenVersion + 1);
    assert.ok(!Object.hasOwn(saved, "currentPassword"));
    for (const field of ["password", "role", "isActive"]) {
        assert.ok(saved[field] === original[field], "Unrelated account field changed");
    }
    assert.ok(mongoose.mongo.BSON.serialize(untouched).equals(
        mongoose.mongo.BSON.serialize(await User.collection.findOne({ _id: other.user._id }))));
});

test("email confirmation failures preserve all records and cannot throttle ordinary edits", async () => {
    const { body, bearer } = await account();
    const other = await account();
    const target = { email: credentials().email, name: "Must not persist" };
    await rejected("profile", 400, target, bearer);
    await rejected("profile", 400, { ...target, currentPassword: secret() }, bearer);
    await rejected("profile", 400, { ...target, currentPassword: other.body.password }, bearer);
    await rejected("profile", 400, { ...target, currentPassword: "é".repeat(37) }, bearer);
    await rejected("profile", 400, { ...target, id: other.user.id, currentPassword: body.password }, bearer);
    await rejected("profile", 429, { ...target, currentPassword: body.password }, bearer);
    await api("profile", 200, { name: "Allowed" }, bearer);
    await api("profile", 200, { avatar: "", email: body.email.toUpperCase() }, bearer);
    await rejected("profile", 400, target, other.bearer);
});

async function raceChanges(accounts, emails) {
    return Promise.all(accounts.map(async ({ bearer, body }, i) => {
        const response = await fetch(ctx.base + "/api/auth/profile", {
            method: "PUT", headers: { authorization: bearer, "Content-Type": "application/json" },
            body: JSON.stringify({ email: emails[i], currentPassword: body.password, name: "Claim " + i }),
            signal: AbortSignal.timeout(15000),
        });
        assert.equal(response.headers.get("cache-control"), "private, no-store");
        const data = await response.json();
        assert.equal(data.success, response.ok);
        assert.ok(!JSON.stringify(data).includes(body.password));
        assert.ok(!data.token && !data.user?.password && !data.user?.currentPassword);
        if (response.ok) assert.equal(data.requiresLogin, true);
        return response.status;
    }));
}

test("two accounts competing for a normalized email preserve the entire losing account", async () => {
    const accounts = [await account(), await account()];
    const contenders = await Promise.all(accounts.map(({ user }) => User.collection.findOne({ _id: user._id })));
    const target = credentials().email;
    const statuses = await raceChanges(accounts, [target, target.toUpperCase()]);
    assert.deepEqual(statuses.toSorted(), [200, 409]);
    assert.equal(await User.countDocuments({ email: target }), 1);
    for (const [i, prior] of contenders.entries()) {
        const current = await User.collection.findOne({ _id: prior._id });
        if (statuses[i] === 409) {
            assert.ok(mongoose.mongo.BSON.serialize(prior).equals(mongoose.mongo.BSON.serialize(current)));
        } else {
            assert.equal(current.email, target);
            assert.equal(current.name, "Claim " + i);
            assert.equal(current.tokenVersion, prior.tokenVersion + 1);
        }
    }
});

test("two verified writes from the same session change identity exactly once", async t => {
    const owner = await account();
    const emails = [credentials().email, credentials().email];
    // Hold both requests after bcrypt, immediately before the actual driver write.
    const gate = Promise.withResolvers();
    const original = User.collection.findOneAndUpdate;
    let arrived = 0;
    const timer = setTimeout(() => gate.resolve(), 5000);
    t.after(() => clearTimeout(timer));
    t.mock.method(User.collection, "findOneAndUpdate", async function (...args) {
        if (++arrived === 2) gate.resolve();
        await gate.promise;
        return original.apply(this, args);
    });
    const results = await raceChanges([owner, owner], emails);
    assert.equal(arrived, 2);
    assert.deepEqual(results.toSorted(), [200, 409]);
    const winner = results.indexOf(200);
    const saved = await User.collection.findOne({ _id: owner.user._id });
    assert.equal(saved.email, emails[winner]);
    assert.equal(saved.name, "Claim " + winner);
    assert.equal(saved.tokenVersion, 1);
    assert.ok(saved.password === owner.user.password);
    await rejected("me", 401, undefined, owner.bearer);
});

test("password rotation revokes both distinct sessions and preserves rejected requests", async () => {
    const { user, body } = await account();
    const first = await api("login", 200, body);
    // JWT issuance has one-second resolution.
    await delay(1050);
    const second = await api("login", 200, body);
    assert.ok(first.token !== second.token);
    const auth = "Bearer " + first.token;
    const change = { currentPassword: body.password, newPassword: secret() };
    await rejected("change-password", 401, change);
    for (const invalid of [{}, { ...change, currentPassword: secret() },
        { ...change, newPassword: "short" }, { ...change, newPassword: body.password }]) {
        await rejected("change-password", 400, invalid, auth);
    }
    await api("change-password", 200, change, auth);
    const saved = await User.findById(user.id).select("+password");
    assert.equal(saved.tokenVersion, 1);
    assert.equal(bcrypt.getRounds(saved.password), 12);
    assert.ok(await saved.comparePassword(change.newPassword));
    for (const session of [first, second]) {
        await rejected("me", 401, undefined, "Bearer " + session.token);
    }
    await rejected("login", 401, body);
    const fresh = await api("login", 200, { email: body.email, password: change.newPassword });
    await api("me", 200, undefined, "Bearer " + fresh.token);
    await rejected("change-password", 429, change, "Bearer " + fresh.token);
});
