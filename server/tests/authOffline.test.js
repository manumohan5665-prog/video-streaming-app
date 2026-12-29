const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");
const jwt = require("jsonwebtoken");
const User = require("../models/User");
const auth = require("../controllers/authController");
const protect = require("../middleware/authMiddleware");
const roles = require("../middleware/roleMiddleware");
const generate = require("../utils/generateToken");

const credential = () => randomBytes(16).toString("hex");
const email = "test@example.invalid";
const password = credential();
process.env.JWT_SECRET = credential() + credential();
process.env.JWT_EXPIRE = "15m";

function response() {
    return {
        status(code) { this.code = code; return this; },
        json(value) { this.body = value; return this; },
    };
}

test("signup, login and password validation reject bad inputs before persistence", async t => {
    const lookup = t.mock.method(User, "findOne", assert.fail);
    const byId = t.mock.method(User, "findById", assert.fail);
    const full = { name: "Example", email, password };
    const long = "é".repeat(37);
    for (const body of [{ email, password }, { name: "Test", password }, { name: "Test", email },
        { ...full, name: 10 }, { ...full, email: [] }, { ...full, password: "short" },
        { ...full, password: long }, { ...full, name: " " }]) {
        assert.equal((await auth.signup({ body }, response())).code, 400);
    }
    for (const body of [{ email }, { password }, { email: {}, password }]) {
        assert.equal((await auth.login({ body }, response())).code, 400);
    }
    assert.equal((await auth.login({ body: { email, password: long } }, response())).code, 401);
    for (const body of [{ currentPassword: password }, { newPassword: password },
        { currentPassword: password, newPassword: long }, { currentPassword: long, newPassword: password },
        { currentPassword: password, newPassword: "short" }]) {
        assert.equal((await auth.changePassword({ body }, response())).code, 400);
    }
    assert.equal(lookup.mock.callCount() + byId.mock.callCount(), 0);
});

test("partial profile updates and unchanged addresses need no password or version bump", async t => {
    const user = new User({ name: "Example", email, password });
    const lookup = t.mock.method(User, "findOne", assert.fail);
    const writes = t.mock.method(User, "findOneAndUpdate", async (_, update) => ({
        ...user.toObject(), ...update.$set,
    }));
    for (const body of [{}, { email: 1 }, { email: "bad" }, { email: "" },
        { name: "x" }, { avatar: "http://example.invalid" }, { avatar: 3 },
        { name: "Other", role: "admin" }, { password }, { _id: user.id }]) {
        assert.equal((await auth.updateProfile({ user, body }, response())).code, 400);
    }
    const same = { email: "  TEST@EXAMPLE.INVALID " };
    assert.equal((await auth.updateProfile({ user, body: same }, response())).code, 200);
    assert.equal(writes.mock.callCount(), 0);
    const body = { ...same, avatar: "https://example.invalid/image" };
    const result = await auth.updateProfile({ user, body }, response());
    assert.equal(result.code, 200);
    assert.equal(result.body.user.email, email);
    assert.equal(result.body.user.name, "Example");
    assert.equal(result.body.user.avatar, body.avatar);
    assert.equal(user.role, "user");
    assert.equal(writes.mock.callCount(), 1);
    assert.deepEqual(writes.mock.calls[0].arguments[1], { $set: { avatar: body.avatar } });
    assert.equal(lookup.mock.callCount(), 0);
});

test("email changes verify bcrypt before one conditional update and never store confirmation", async t => {
    const user = new User({ name: "Example", email });
    const hash = await require("bcryptjs").hash(password, 4);
    const lookup = t.mock.method(User.collection, "findOne", async () => ({
        ...user.toObject(), password: hash,
    }));
    const write = t.mock.method(User.collection, "findOneAndUpdate", async () => ({
        ...user.toObject(), email: "new@example.invalid", tokenVersion: 1,
    }));
    const change = currentPassword => auth.updateProfile({
        user, body: { email: "  NEW@EXAMPLE.INVALID ", currentPassword },
    }, response());
    for (const invalid of [undefined, "", " ", "é".repeat(37), 1, {}]) {
        assert.equal((await change(invalid)).code, 400);
    }
    assert.equal(lookup.mock.callCount(), 0);
    const wrong = credential();
    const rejected = await change(wrong);
    assert.equal(rejected.code, 400);
    assert.ok(!JSON.stringify(rejected.body).includes(wrong));
    assert.equal(write.mock.callCount(), 0);
    const result = await change(password);
    assert.equal(result.code, 200);
    assert.equal(result.body.requiresLogin, true);
    assert.equal(result.body.user.email, "new@example.invalid");
    assert.equal(write.mock.callCount(), 1);
    const [filter, update] = write.mock.calls[0].arguments;
    assert.deepEqual(filter, { _id: user._id, email, tokenVersion: 0, isActive: true });
    assert.equal(update.$inc.tokenVersion, 1);
    assert.equal(update.$set.email, "new@example.invalid");
    assert.deepEqual(Object.keys(update.$set).sort(), ["email", "updatedAt"]);
    for (const value of [password, hash, "currentPassword", "tokenVersion"]) {
        assert.ok(!JSON.stringify(result.body).includes(value));
    }
    write.mock.mockImplementation(async () => null);
    assert.equal((await change(password)).code, 409);
});

test("email quota is per account, skips ordinary edits and refuses the sixth attempt", async t => {
    const user = new User({ name: "Example", email });
    const other = new User({ name: "Other", email: "other@example.invalid" });
    t.mock.method(User, "findById", id => ({ select: () => id === user.id ? user : other }));
    t.mock.method(User, "findOneAndUpdate", async () => user);
    const server = require("../server").app.listen(0, "127.0.0.1");
    t.after(() => new Promise(done => server.close(done)));
    await require("node:events").once(server, "listening");
    const send = async (account, body) => {
        const result = await fetch("http://127.0.0.1:" + server.address().port + "/api/auth/profile", {
            method: "PUT", body: JSON.stringify(body),
            headers: { "Content-Type": "application/json", authorization: "Bearer " + generate(account.id, 0) },
        });
        assert.equal(result.headers.get("cache-control"), "private, no-store");
        await result.json();
        return result.status;
    };
    const body = { email: "new@example.invalid" };
    for (let i = 0; i < 5; i++) assert.equal(await send(user, body), 400);
    assert.equal(await send(user, body), 429);
    assert.equal(await send(other, body), 400);
    assert.equal(await send(user, { name: "Updated" }), 200);
    assert.equal(await send(user, { avatar: "", email: email.toUpperCase() }), 200);
});

test("a password save cannot overwrite a concurrent session revocation", async t => {
    const hash = await require("bcryptjs").hash(password, 4);
    const user = new User({ name: "Example", email, tokenVersion: 3 });
    t.mock.method(User.collection, "findOne", async () => ({ ...user.toObject(), password: hash }));
    const save = t.mock.method(User.collection, "updateOne", async () => ({ matchedCount: 0 }));
    const body = { currentPassword: password, newPassword: credential() };
    const result = await auth.changePassword({ user, body }, response());
    assert.equal(result.code, 409);
    assert.equal(save.mock.callCount(), 1);
    const [filter, update] = save.mock.calls[0].arguments;
    assert.equal(filter.tokenVersion, 3);
    assert.equal(filter.isActive, true);
    assert.equal(update.$inc.tokenVersion, 1);
    assert.ok(update.$set.password !== body.newPassword);
});

test("duplicate and unexpected database errors have safe responses", async t => {
    t.mock.method(console, "error", () => {});
    const body = { name: "Test", email, password };
    for (const code of [11000, 500]) {
        const fail = () => { throw Object.assign(new Error("synthetic private detail"), { code }); };
        const lookup = t.mock.method(User, "findOne", fail);
        const write = t.mock.method(User, "findOneAndUpdate", fail);
        for (const result of [
            await auth.signup({ body }, response()),
            await auth.updateProfile({ user: { email }, body: { name: "Updated" } }, response()),
        ]) {
            assert.equal(result.code, code === 11000 ? 409 : 500);
            assert.ok(!JSON.stringify(result.body).includes("synthetic private detail"));
        }
        lookup.mock.restore();
        write.mock.restore();
    }
});

test("signed session lifetime, algorithm, account state and version checks", async t => {
    const user = new User({ name: "Tester", email, password });
    const token = generate(user.id, 0);
    const claims = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"] });
    assert.equal(claims.exp - claims.iat, 900);
    const sign = options => jwt.sign({ id: user.id, tokenVersion: 0 }, process.env.JWT_SECRET, options);
    let account = user;
    t.mock.method(User, "findById", () => ({ select: () => account }));
    const check = async authorization => {
        const req = { headers: { authorization } };
        const res = response();
        await protect(req, res, () => res.status(200));
        return res.code;
    };
    for (const header of [undefined, "Basic invalid", "Bearer ", "Bearer invalid",
        "Bearer " + sign({ expiresIn: -1 }), "Bearer " + sign({ algorithm: "HS384" })]) {
        assert.equal(await check(header), 401);
    }
    const header = "Bearer " + token;
    assert.equal(await check(header), 200);
    user.tokenVersion++;
    assert.equal(await check(header), 401);
    user.isActive = false;
    assert.equal(await check(header), 403);
    account = null;
    assert.equal(await check(header), 401);
});

test("admin role middleware denies unauthenticated and ordinary accounts", () => {
    const guard = roles("admin");
    for (const [user, code] of [[null, 401], [{ role: "user" }, 403], [{ role: "admin" }, 200]]) {
        const res = response();
        guard({ user }, res, () => res.status(200));
        assert.equal(res.code, code);
    }
});

test("auth parser and middleware errors are private and omit request contents", async t => {
    const { app } = require("../server");
    const server = app.listen(0, "127.0.0.1");
    t.after(() => new Promise(done => server.close(done)));
    await require("node:events").once(server, "listening");
    const url = "http://127.0.0.1:" + server.address().port + "/api/auth/";
    for (const [path, body, code] of [["me", undefined, 401], ["login", "{synthetic", 400],
        ["signup", "x".repeat(103000), 413]]) {
        const res = await fetch(url + path, {
            method: body ? "POST" : "GET", body, headers: { "Content-Type": "application/json" },
        });
        assert.equal(res.status, code);
        assert.equal(res.headers.get("cache-control"), "private, no-store");
        assert.doesNotMatch(await res.text(), /synthetic|SyntaxError/);
    }
});
