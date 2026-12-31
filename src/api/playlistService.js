import { endpoints, isObjectId } from "../config/api.js";
import { isCounter, validDate } from "../utils/video.js";
import { ApiError } from "./ApiError.js";
import { readPage } from "./videoService.js";

const paths = endpoints.playlists;
const fields = ["name", "description", "visibility"];

export function playlistInput({ name, description = "", visibility = "private" }) {
    if (typeof name !== "string" || name.trim().length < 2 || name.trim().length > 100) {
        throw new ApiError("validation", "Enter a playlist name of 2 to 100 characters.");
    }
    if (typeof description !== "string" || description.trim().length > 500) {
        throw new ApiError("validation", "Keep the description within 500 characters.");
    }
    if (!["private", "public"].includes(visibility)) {
        throw new ApiError("validation", "Choose private or public visibility.");
    }
    return { name: name.trim(), description: description.trim(), visibility };
}

function invalid() {
    throw new ApiError("response", "Invalid playlist response.");
}

function metadata(row) {
    if (!isObjectId(row?._id) || typeof row.name !== "string" || row.name.trim().length < 2
        || row.name.length > 100 || typeof row.description !== "string" || row.description.length > 500
        || !["private", "public"].includes(row.visibility)) invalid();
    const { name, description, visibility } = row;
    return { id: row._id.toLowerCase(), name, description, visibility };
}

function summary(row) {
    const item = metadata(row);
    if (!isCounter(row.videoCount) || row.videoCount > 100 || !validDate(row.updatedAt)) invalid();
    return { ...item, videoCount: row.videoCount, updatedAt: row.updatedAt };
}

export function myPlaylists(request, { page }, signal) {
    return listPlaylists(request, page, signal, false);
}

export function publicPlaylists(request, { page }, signal) {
    return listPlaylists(request, page, signal, true);
}

async function listPlaylists(request, page, signal, discover) {
    if (!Number.isInteger(page) || page < 1 || page > 10000) throw new TypeError("Invalid playlist page");
    const limit = 10;
    const data = await request(discover ? paths.public : paths.mine, {
        auth: discover ? "optional" : "required", query: { page, limit }, signal,
    });
    const p = data?.pagination;
    if (data?.success !== true || !Array.isArray(data.playlists) || data.count !== data.playlists.length
        || p?.currentPage !== page || p.limit !== limit || !isCounter(p.totalPlaylists)
        || p.totalPages !== Math.ceil(p.totalPlaylists / limit)
        || p.hasNextPage !== (page < p.totalPages) || p.hasPrevPage !== (page > 1 && p.totalPages > 0)
        || data.count !== Math.min(limit, Math.max(0, p.totalPlaylists - (page - 1) * limit))) invalid();
    const playlists = data.playlists.map(row => {
        const item = summary(row);
        if (!discover) return item;
        if (item.visibility !== "public" || typeof row.creator !== "string" || !row.creator.trim()) invalid();
        return { ...item, creator: row.creator };
    });
    if (new Set(playlists.map(item => item.id)).size !== playlists.length) invalid();
    return { playlists, pagination: p };
}

export async function playlistDetail(request, { id, signedIn, includeVideos = false }, signal) {
    const limit = includeVideos ? 100 : 1;
    const data = await request(paths.detail(id), { auth: "optional", query: { limit }, signal });
    if (data?.success !== true) invalid();
    const item = summary(data.playlist);
    const { isOwner } = data.playlist;
    if (item.id !== id || typeof isOwner !== "boolean" || (isOwner && !signedIn)
        || (!isOwner && item.visibility === "private")) invalid();
    if (!includeVideos) return { ...item, isOwner };
    const page = readPage({ ...data, videos: data.playlist.videos }, { page: 1, limit });
    if (page.count !== item.videoCount || page.pagination.totalVideos !== item.videoCount) invalid();
    return { ...item, isOwner, videos: page.videos };
}

export function changeMembership(request, session, playlist, videoId, add) {
    return write(session, playlist.id, async () => {
        if (playlist.isOwner !== true) throw new ApiError("auth", "Playlist unavailable.", 404);
        if (!isObjectId(videoId) || typeof add !== "boolean") throw new TypeError("Invalid playlist operation");
        const present = playlist.videos.some(video => video.id === videoId);
        if (present === add) throw new ApiError("conflict", "Membership changed.", add ? 409 : 404);
        // Stored slots can include hidden entries. Let the server reclaim those at capacity.
        if (add && playlist.videos.length >= 100) throw new ApiError("conflict", "Playlist full.", 409);
        const data = await request(paths.member(playlist.id, videoId), {
            auth: "required", method: add ? "POST" : "DELETE", signal: session,
        });
        if (data?.success !== true) invalid();
    });
}

// Only one write per playlist and session, including across remounts.
const pending = new WeakMap();
async function write(session, key, operation) {
    session.throwIfAborted();
    const keys = pending.get(session) ?? new Set();
    if (keys.has(key)) throw new ApiError("busy", "A playlist change is already in progress.");
    pending.set(session, keys);
    keys.add(key);
    try {
        const result = await operation();
        session.throwIfAborted();
        return result;
    } finally {
        keys.delete(key);
    }
}

export function createPlaylist(request, session, draft) {
    return write(session, "create", async () => {
        const body = playlistInput(draft);
        const data = await request(paths.create, { auth: "required", method: "POST", body, signal: session });
        if (data?.success !== true) invalid();
        const item = metadata(data.playlist);
        if (fields.some(key => item[key] !== body[key])) invalid();
        return item;
    });
}

async function verifyOwner(request, session, original) {
    if (original.isOwner !== true) throw new ApiError("auth", "Playlist unavailable.", 404);
    const current = await playlistDetail(request, { id: original.id, signedIn: true }, session);
    session.throwIfAborted();
    if (!current.isOwner) throw new ApiError("auth", "Playlist unavailable.", 404);
    if (current.updatedAt !== original.updatedAt || fields.some(key => current[key] !== original[key])) {
        throw new ApiError("conflict", "Playlist changed. Reload before editing.", 409);
    }
}

export function updatePlaylist(request, session, original, draft) {
    return write(session, original.id, async () => {
        const values = playlistInput(draft);
        const body = Object.fromEntries(fields.filter(key => values[key] !== original[key]).map(key => [key, values[key]]));
        if (!Object.keys(body).length) throw new ApiError("validation", "Change a field before saving.");
        await verifyOwner(request, session, original);
        const data = await request(paths.detail(original.id), { method: "PATCH", auth: "required", body, signal: session });
        if (data?.success !== true) invalid();
        const item = metadata(data.playlist);
        if (item.id !== original.id || Object.keys(body).some(key => item[key] !== body[key])) invalid();
        return item;
    });
}

export function deletePlaylist(request, session, original) {
    return write(session, original.id, async () => {
        await verifyOwner(request, session, original);
        const data = await request(paths.detail(original.id), { method: "DELETE", auth: "required", signal: session });
        if (data?.success !== true) invalid();
    });
}
