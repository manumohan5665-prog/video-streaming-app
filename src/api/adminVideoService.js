import { endpoints, isObjectId } from "../config/api.js";
import { adaptAdminVideo, categories, isCounter, isTitle, mediaUrl } from "../utils/video.js";
import { readPage } from "./videoService.js";
import { ApiError } from "./ApiError.js";

function invalid() {
    throw new ApiError("response", "Unexpected administrator video response.");
}

export async function adminCatalog(request, { page, status, limit = 12 }, signal) {
    if (!["draft", "published"].includes(status) || !Number.isInteger(page) || page < 1 || page > 10000
        || !Number.isInteger(limit) || limit < 1 || limit > 50) throw new ApiError("request", "Invalid catalog filters.");
    const query = { page, status, limit };
    const data = await request(endpoints.adminVideos.list, { auth: "required", signal, query });
    const result = readPage(data, query, null, adaptAdminVideo);
    if (result.videos.some(video => video.isPublished !== (status === "published"))) invalid();
    return result;
}

function detail(data, id) {
    if (data?.success !== true) invalid();
    const video = adaptAdminVideo(data.video);
    if (id && video.id !== id.toLowerCase()) invalid();
    return video;
}

export async function adminVideo(request, id, signal) {
    if (!isObjectId(id)) throw new ApiError("request", "Invalid video ID.");
    return detail(await request(endpoints.adminVideos.detail(id), { auth: "required", signal }), id);
}

export const fields = {
    title: "Title", creator: "Creator", category: "Category", duration: "Duration",
    thumbnail: "Thumbnail URL", videoUrl: "YouTube embed URL", description: "Description",
};

export function metadataInput(values) {
    const body = {};
    for (const [key, label] of Object.entries(fields)) {
        const value = values[key];
        if (typeof value !== "string" || !value.trim()) throw new ApiError("validation", label + " is required.");
        body[key] = value.trim();
    }
    const errors = [
        [body.title.length < 3 || body.title.length > 150, "Use 3 to 150 characters for the title."],
        [body.creator.length > 100, "Use up to 100 characters for the creator."],
        [body.description.length > 5000, "Use up to 5000 characters for the description."],
        [!categories.includes(body.category), "Select a valid category."],
        [!/^(?:\d+:[0-5]\d|[0-5]?\d:[0-5]\d:[0-5]\d)$/.test(body.duration), "Use MM:SS or HH:MM:SS for duration."],
        [!mediaUrl(body.thumbnail), "Enter a valid HTTPS thumbnail URL without credentials."],
        [!mediaUrl(body.videoUrl, true), "Enter a valid HTTPS YouTube embed URL with an 11-character video ID."],
    ];
    const error = errors.find(([failed]) => failed);
    if (error) throw new ApiError("validation", error[1]);
    return body;
}

const pending = new WeakSet();
export async function saveMetadata(request, session, original, values) {
    session.throwIfAborted();
    if (pending.has(session)) throw new ApiError("busy", "A save is in progress.");
    const body = metadataInput(values);
    if (original) {
        if (!isObjectId(original.id)) throw new ApiError("request", "Invalid video ID.");
        for (const key of Object.keys(body)) if (body[key] === original[key]) delete body[key];
        if (!Object.keys(body).length) throw new ApiError("validation", "Change a field before saving.");
    } else {
        body.isPublished = false;
    }
    pending.add(session);
    try {
        const path = original ? endpoints.videos.detail(original.id) : endpoints.videos.list;
        const data = await request(path, {
            auth: "required", signal: session, method: original ? "PUT" : "POST", body,
        });
        session.throwIfAborted();
        const video = detail(data, original?.id);
        if (Object.keys(body).some(key => video[key] !== body[key])) invalid();
        return video;
    } finally {
        pending.delete(session);
    }
}

export async function changeVideoState(request, session, original, action) {
    session.throwIfAborted();
    if (!isObjectId(original?.id) || typeof original.isPublished !== "boolean"
        || !["delete", original.isPublished ? "unpublish" : "publish"].includes(action)) {
        throw new ApiError("validation", "Invalid video action.");
    }
    if (pending.has(session)) throw new ApiError("busy", "A video change is in progress.");
    pending.add(session);
    try {
        // Check the confirmed snapshot again before sending a destructive request.
        const current = await adminVideo(request, original.id, session).catch(error => {
            if (session.aborted || error.status) throw error;
            throw new ApiError("preflight", "Could not verify this video. No change was sent.");
        });
        session.throwIfAborted();
        if (["isPublished", ...Object.keys(fields)].some(key => current[key] !== original[key])) {
            throw new ApiError("stale", "This video changed. Review the refreshed library.");
        }
        const remove = action === "delete";
        const isPublished = action === "publish";
        const data = await request(endpoints.videos.detail(original.id), {
            auth: "required", signal: session,
            ...(remove ? { method: "DELETE" } : { method: "PUT", body: { isPublished } }),
        });
        session.throwIfAborted();
        if (remove) {
            if (data?.success !== true || data.video?._id !== current.id || !isTitle(data.video.title)
                || !["likes", "favorites", "watchLater", "history"].every(key =>
                    isCounter(data.deletedInteractions?.[key]))) invalid();
        } else if (detail(data, original.id).isPublished !== isPublished) invalid();
    } finally {
        pending.delete(session);
    }
}
