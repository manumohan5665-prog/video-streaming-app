const { before, after } = require("node:test");
const { spawn } = require("node:child_process");
const { randomBytes } = require("node:crypto");
const { mkdtempSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join, resolve } = require("node:path");
const { once } = require("node:events");
const { setTimeout: delay } = require("node:timers/promises");
const { createServer } = require("node:net");
const mongoose = require("mongoose");
const express = require("express");

const host = "127.0.0.1";

function checkConfiguration(env) {
    if (env.NODE_ENV !== "test" || env.VIDTUBE_PLAYLIST_TEST !== "local-replica" ||
        Object.keys(env).some(key => /^(MONGO(DB)?_URI|TEST_MONGO(DB)?_URI|JWT_SECRET)$/i.test(key))) {
        throw new Error("Playlist tests require explicit isolated local mode without database or JWT settings. See tests/README.md");
    }
}

function verifyOwner(child, directory, options, status) {
    const binding = options.net.bindIp;
    const addresses = Array.isArray(binding) ? binding : [binding];
    if (!child.pid || child.exitCode !== null || child.signalCode !== null ||
        status.pid !== child.pid || resolve(options.storage.dbPath) !== resolve(directory) ||
        addresses.length !== 1 || addresses[0] !== host) {
        throw new Error("Test database ownership check failed");
    }
}

async function freePort() {
    const socket = createServer().listen(0, host);
    await once(socket, "listening");
    const port = socket.address().port;
    await new Promise(done => socket.close(done));
    return port;
}

function localSuite({ application = false, setup } = {}) {
    checkConfiguration(process.env);
    const context = {};
    let child, client, server, owned = false;
    const stopChild = () => {
        if (child?.pid && child.exitCode === null && child.signalCode === null) child.kill();
    };
    const interrupt = () => { stopChild(); process.exit(130); };

    after(async () => {
        try {
            server?.closeAllConnections();
            if (server) await new Promise(done => server.close(done));
            await mongoose.disconnect();
            if (owned && child.exitCode === null && !child.signalCode) {
                const admin = client.db("admin");
                const { parsed } = await admin.command({ getCmdLineOpts: 1 });
                verifyOwner(child, context.directory, parsed, await admin.command({ serverStatus: 1 }));
                // Successful shutdown closes the socket before replying.
                await admin.command({ shutdown: 1, force: true, timeoutSecs: 1 }).catch(error => {
                    if (!(error instanceof mongoose.mongo.MongoNetworkError)) throw error;
                });
                for (let i = 0; i < 50 && child.exitCode === null; i++) await delay(100);
            }
        } finally {
            stopChild();
            await client?.close();
            process.off("exit", stopChild);
            process.off("SIGINT", interrupt);
            process.off("SIGTERM", interrupt);
            delete process.env.JWT_SECRET;
            if (application) {
                delete process.env.MONGO_URI;
                delete process.env.PORT;
                delete process.env.JWT_EXPIRE;
            }
        }
    });

    before(async () => {
        const suffix = randomBytes(10).toString("hex");
        const port = await freePort();
        const address = host + ":" + port;
        const replica = "rs" + suffix;
        const database = "vt_playlist_test_" + suffix;
        const directory = mkdtempSync(join(tmpdir(), "vt-playlist-"));
        context.directory = directory;
        console.log("Temporary playlist data:", directory);
        process.once("exit", stopChild);
        process.once("SIGINT", interrupt);
        process.once("SIGTERM", interrupt);
        child = spawn("mongod", [
            "--dbpath", directory, "--bind_ip", host, "--port", String(port),
            "--replSet", replica, "--logpath", join(directory, "mongo.log"),
            "--wiredTigerCacheSizeGB", "0.3",
        ], { windowsHide: true, stdio: "ignore" });
        await once(child, "spawn");
        const uri = "mongodb://" + address + "/";
        client = new mongoose.mongo.MongoClient(uri, {
            directConnection: true, serverSelectionTimeoutMS: 10000,
        });
        await client.connect();
        const admin = client.db("admin");
        const { parsed } = await admin.command({ getCmdLineOpts: 1 });
        verifyOwner(child, directory, parsed, await admin.command({ serverStatus: 1 }));
        owned = true;
        await admin.command({ replSetInitiate: { _id: replica, members: [{ _id: 0, host: address }] } });
        for (let i = 0; i < 60; i++) {
            const hello = await admin.command({ hello: 1 });
            if (hello.isWritablePrimary && hello.setName === replica && hello.primary === address) break;
            if (i === 59) throw new Error("Local test replica did not elect a primary");
            await delay(250);
        }
        process.env.JWT_SECRET = randomBytes(64).toString("hex");
        let app;
        if (application) {
            process.env.MONGO_URI = uri + database +
                "?replicaSet=" + replica + "&directConnection=true&serverSelectionTimeoutMS=10000";
            process.env.PORT = String(await freePort());
            process.env.JWT_EXPIRE = "15m";
            server = await require("../../server").startServer(host);
        } else {
            app = express();
            app.use("/api/playlists", require("../../routes/playlistRoutes"));
            app.use(express.json());
            app.use("/api/videos", require("../../routes/videoRoutes"));
            await mongoose.connect(uri + database, {
                replicaSet: replica, directConnection: true, serverSelectionTimeoutMS: 10000,
            });
        }
        if (mongoose.connection.name !== database || mongoose.connection.port !== port ||
            mongoose.connection.host !== host) {
            throw new Error("Unexpected playlist test database target");
        }
        if (!application) {
            await Promise.all(Object.values(mongoose.models).map(model => model.init()));
            server = app.listen(0, host);
            await once(server, "listening");
        }
        console.log("Verified local target:", database, "MongoDB/HTTP ports:", port, server.address().port);
        context.base = "http://" + host + ":" + server.address().port;
        if (!application) Object.assign(context, await require("./playlistFixtures")(context.base));
        if (setup) await setup(context);
    });
    return context;
}

module.exports = { localSuite, checkConfiguration, verifyOwner };
