import { endpoints } from "../config/api.js";
import { isCounter } from "../utils/video.js";
import { ApiError } from "./ApiError.js";
import { collectionChanges } from "./collectionService.js";

const fields = { like: "isLiked", favorite: "isFavorite", watchLater: "isWatchLater" };

function invalid() {
    throw new ApiError("response", "Invalid interaction response.");
}

export async function getInteractions(request, id, signal) {
    const data = await request(endpoints.interactions.status(id), { auth: "required", signal });
    const flags = data?.interactions;
    if (data?.success !== true || Object.values(fields).some(key => typeof flags?.[key] !== "boolean")) invalid();
    return { like: flags.isLiked, favorite: flags.isFavorite, watchLater: flags.isWatchLater };
}

// Keep only in-flight writes. A player reopened during a write must wait
// before reading status, even if the original component has unmounted.
const sessions = new WeakMap();

export function statusLoader(session) {
    return async (request, id, signal) => {
        const pending = sessions.get(session)?.get(id);
        if (pending) await Promise.allSettled(pending.values());
        signal.throwIfAborted();
        session.throwIfAborted();
        return getInteractions(request, id, signal);
    };
}

export function setInteraction(request, session, id, action, enabled) {
    session.throwIfAborted();
    if (!Object.hasOwn(fields, action) || typeof enabled !== "boolean") throw new TypeError("Invalid interaction");
    const path = endpoints.interactions[action](id);
    const videos = sessions.get(session) ?? new Map();
    const pending = videos.get(id) ?? new Map();
    if (pending.has(action)) return pending.get(action);

    const result = Promise.resolve().then(async () => {
        session.throwIfAborted();
        const data = await request(path, {
            auth: "required", method: enabled ? "POST" : "DELETE", signal: session,
        });
        session.throwIfAborted();
        const field = action === "like" ? "liked" : fields[action];
        if (data?.success !== true || data[field] !== enabled
            || (action === "like" && !isCounter(data.likes))) invalid();
        return enabled;
    }).finally(() => {
        pending.delete(action);
        if (!pending.size) videos.delete(id);
        collectionChanges(session, { like: "likes", favorite: "favorites", watchLater: "watchLater" }[action]).refresh();
    });
    pending.set(action, result);
    videos.set(id, pending);
    sessions.set(session, videos);
    return result;
}
