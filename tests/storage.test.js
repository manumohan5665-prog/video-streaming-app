import test from "node:test";
import assert from "node:assert/strict";
import { getStorage, setStorage } from "../src/utils/storage.js";

const favourites = "streamly-favourites";
const history = "streamly-recently-watched";

function fixture(t, raw) {
    const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    const storage = {
        getItem: () => raw,
        setItem: (key, value) => { raw = value; },
    };
    Object.defineProperty(globalThis, "localStorage", { configurable: true, value: storage });
    t.after(() => {
        if (original) Object.defineProperty(globalThis, "localStorage", original);
        else delete globalThis.localStorage;
    });
    return storage;
}

test("missing and malformed collections fall back without writes", (t) => {
    const storage = fixture(t, null);
    for (const raw of [null, "undefined", "{", "{}", "null"]) {
        storage.getItem = () => raw;
        storage.setItem = t.mock.fn();
        assert.deepEqual(getStorage(favourites), []);
        assert.equal(storage.setItem.mock.callCount(), 0);
    }
});

test("retain unique positive IDs in order and cap only history", (t) => {
    fixture(t, "[3,null,3,7,6,5,4,2,1,-1]");
    assert.deepEqual(getStorage(history), [3, 7, 6, 5, 4, 2]);
    assert.deepEqual(getStorage(favourites), [3, 7, 6, 5, 4, 2, 1]);
});

test("only concrete arrays replace stored data", (t) => {
    fixture(t, "[1]");
    setStorage(favourites, undefined);
    setStorage(favourites, () => []);
    assert.deepEqual(getStorage(favourites), [1]);
    setStorage(favourites, [2, 4]);
    assert.deepEqual(getStorage(favourites), [2, 4]);
    setStorage(favourites, []);
    assert.deepEqual(getStorage(favourites), []);
});

test("blocked reads and full storage do not throw", (t) => {
    const storage = fixture(t, null);
    storage.getItem = storage.setItem = () => { throw new Error("unavailable"); };
    assert.deepEqual(getStorage(history), []);
    assert.doesNotThrow(() => setStorage(history, [1]));
});
