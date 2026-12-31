import { endpoints } from "../config/api.js";
import { isCounter, validDate } from "../utils/video.js";
import { ApiError } from "./ApiError.js";
import { readPage } from "./videoService.js";

const dates = { favorites: "favoritedAt", likes: "likedAt", watchLater: "savedAt", history: "lastWatchedAt" };

function invalid() {
    throw new ApiError("response", "Invalid collection response.");
}

function validWatch(row) {
    return isCounter(row?.watchCount) && row.watchCount > 0 && validDate(row.lastWatchedAt);
}

export async function listCollection(request, { kind, page, limit }, signal) {
    if (!Object.hasOwn(dates, kind) || !Number.isInteger(page) || page < 1 || page > 10000
        || !Number.isInteger(limit) || limit < 1 || limit > 50) throw new TypeError("Invalid collection query");
    const data = await request(endpoints.collections[kind], { auth: "required", query: { page, limit }, signal });
    if (!Array.isArray(data?.videos)) invalid();
    const videos = data.videos.map(row => {
        if (!validDate(row?.[dates[kind]]) || (kind === "history" && !validWatch(row))) invalid();
        return row.video;
    });
    const result = readPage({ ...data, videos }, { page, limit });
    if (kind === "history") {
        result.videos.forEach((video, index) => {
            video.watchCount = data.videos[index].watchCount;
        });
    }
    return result;
}

// Each session owns its own invalidation signals. Never cache private rows here.
const libraries = new WeakMap();
export function collectionChanges(session, kind) {
    if (!libraries.has(session)) libraries.set(session, new Map());
    const library = libraries.get(session);
    if (!library.has(kind)) {
        let version = 0;
        const listeners = new Set();
        library.set(kind, {
            snapshot: () => version,
            subscribe(listener) {
                listeners.add(listener);
                return () => listeners.delete(listener);
            },
            refresh() {
                if (session.aborted) return;
                version++;
                listeners.forEach(listener => listener());
            },
        });
    }
    return library.get(kind);
}

// A clear issued just after navigation must follow the previous watch.
// Never carry queued work into a replacement login or retry a failed write.
const historyWrites = new WeakMap();
function enqueueHistory(session, operation) {
    const previous = historyWrites.get(session) ?? Promise.resolve();
    const result = previous.then(() => {
        session.throwIfAborted();
        return operation();
    }).finally(() => {
        collectionChanges(session, "history").refresh();
    });
    historyWrites.set(session, result.then(() => {}, () => {}));
    return result;
}

export function recordHistory(request, session, id) {
    return enqueueHistory(session, async () => {
        const data = await request(endpoints.interactions.history(id), {
            auth: "required", method: "POST", signal: session,
        });
        if (data?.success !== true || data.history?.video !== id || !validWatch(data.history)) invalid();
        return data.history.watchCount;
    });
}

export async function deleteHistory(request, session, id) {
    const path = id === null ? endpoints.collections.history : endpoints.collections.historyItem(id);
    return enqueueHistory(session, async () => {
        const data = await request(path, { auth: "required", method: "DELETE", signal: session });
        if (data?.success !== true || (id === null ? !isCounter(data.deletedCount) : typeof data.removed !== "boolean")) invalid();
    });
}
