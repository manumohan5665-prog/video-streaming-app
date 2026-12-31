import { isObjectId } from "../config/api.js";
import { getStorage, setStorage } from "./storage.js";

const playlists = "streamly-playlists";
const recent = "streamly-recently-watched";

// Check ObjectIds first. A 24-digit route can be a valid API ID even with leading zeros.
export function videoReference(value) {
    if (isObjectId(value)) return { source: "api", id: value.toLowerCase() };
    if (typeof value === "string" && /^[1-9]\d*$/.test(value)) value = Number(value);
    return Number.isSafeInteger(value) && value > 0 ? { source: "static", id: value } : null;
}

export function resolveStaticVideos(ids, videos) {
    const byId = new Map(videos.map(video => [video.id, video]));
    return ids.map(id => byId.get(id)).filter(Boolean);
}

export function toggleId(ids, id) {
    return ids.includes(id) ? ids.filter(item => item !== id) : [...ids, id];
}

// Keep up to six per source so API activity cannot evict the legacy history.
function history(ids) {
    let local = 0;
    let api = 0;
    return ids.filter(id => typeof id === "number" ? ++local <= 6 : ++api <= 6);
}

export function rememberVideo(ids, id) {
    if (ids[0] === id) return ids;
    return history([id, ...ids.filter(item => item !== id)]);
}

export function guestApiKey(key) {
    return "vidtube-guest-v1:" + key;
}

// Only API IDs and their positions belong in the extra key. The original key
// remains authoritative for numeric IDs and user-created playlist metadata.
function apiEntries(ids) {
    return ids.flatMap((id, index) => isObjectId(id) ? [{ index, id: id.toLowerCase() }] : []);
}

function restoreOrder(local, entries) {
    if (!Array.isArray(entries)) return local;
    const seen = new Set();
    const result = [];
    let cursor = 0;
    for (const entry of entries) {
        if (!isObjectId(entry?.id) || !Number.isSafeInteger(entry.index) || entry.index < 0) continue;
        const id = entry.id.toLowerCase();
        if (seen.has(id)) continue;
        seen.add(id);
        while (cursor < local.length && result.length < entry.index) result.push(local[cursor++]);
        result.push(id);
    }
    return result.concat(local.slice(cursor));
}

export function readGuestCollection(key) {
    const local = getStorage(key);
    let extra;
    try {
        extra = JSON.parse(localStorage.getItem(guestApiKey(key)));
    } catch {
        return local;
    }
    if (!Array.isArray(extra)) return local;
    if (key === playlists) {
        const members = new Map(extra.filter(row => Number.isSafeInteger(row?.playlistId))
            .map(row => [row.playlistId, row.entries]));
        return local.map(row => ({ ...row, videoIds: restoreOrder(row.videoIds, members.get(row.id)) }));
    }
    const ids = restoreOrder(local, extra);
    return key === recent ? history(ids) : ids;
}

function split(key, rows) {
    if (key !== playlists) return [rows.filter(Number.isSafeInteger), apiEntries(rows)];
    const local = [];
    const extra = [];
    for (const row of rows) {
        local.push({ ...row, videoIds: row.videoIds.filter(Number.isSafeInteger) });
        const entries = apiEntries(row.videoIds);
        if (entries.length) extra.push({ playlistId: row.id, entries });
    }
    return [local, extra];
}

export function saveGuestChanges(key, previous, next) {
    const [oldLocal, oldApi] = split(key, previous);
    const [local, api] = split(key, next);
    if (JSON.stringify(oldLocal) !== JSON.stringify(local)) setStorage(key, local);
    if (JSON.stringify(oldApi) !== JSON.stringify(api)) setStorage(guestApiKey(key), api);
}
