import { ApiError } from "../api/ApiError.js";
import { isObjectId } from "../config/api.js";

export const categories = Object.freeze(["Education", "Music", "Comedy", "Sports", "Travel"]);

export function isCounter(value) {
    return Number.isSafeInteger(value) && value >= 0;
}

const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
const calendar = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });

export function formatViews(views) {
    return isCounter(views) ? compact.format(views) : "Unknown";
}

// MongoDB dates arrive as UTC ISO strings. Reject calendar rollover (e.g. February 30).
export function validDate(value) {
    if (typeof value !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(value)) return false;
    const date = new Date(value);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 19) === value.slice(0, 19);
}

export function formatUploaded(uploaded) {
    return validDate(uploaded) ? calendar.format(new Date(uploaded)) : "Upload date unavailable";
}

export function mediaUrl(value, embed = false) {
    if (typeof value !== "string" || value.length > 2048 || /[\s\\\p{Cc}]/u.test(value)
        || !/^https:\/\/[^/?#@]+(?:[/?#]|$)/i.test(value) || !URL.canParse(value)) return false;
    const url = new URL(value);
    if (url.username || url.password) return false;
    if (!embed) return true;
    return !url.port && ["www.youtube.com", "www.youtube-nocookie.com"].includes(url.hostname)
        && /^\/embed\/[a-zA-Z0-9_-]{11}$/.test(url.pathname);
}

function invalid() {
    throw new ApiError("response", "Invalid video record.");
}

export function isTitle(value) {
    return typeof value === "string" && value.trim().length >= 3 && value.length <= 150;
}

function metadata(row) {
    const { title, description, category, creator, duration, thumbnail, videoUrl } = row;
    if (!isTitle(title) || typeof description !== "string" || !description.trim() || description.length > 5000
        || !categories.includes(category) || typeof creator !== "string" || !creator.trim() || creator.length > 100
        || typeof duration !== "string" || !/^(?:\d+:[0-5]\d|[0-5]?\d:[0-5]\d:[0-5]\d)$/.test(duration)
        || !mediaUrl(thumbnail) || !mediaUrl(videoUrl, true)) invalid();
    return { title, description, category, creator, duration, thumbnail, videoUrl };
}

export function adaptApiVideo(row) {
    if (row?.isPublished !== true) invalid();
    return adaptAdminVideo(row);
}

export function adaptAdminVideo(row) {
    if (!isObjectId(row?._id) || typeof row.isPublished !== "boolean"
        || (row.legacyId !== undefined && (!Number.isSafeInteger(row.legacyId) || row.legacyId < 1))
        || !isCounter(row.views) || !isCounter(row.likes)
        || typeof row.featured !== "boolean" || typeof row.trending !== "boolean"
        || (row.uploaded !== null && !validDate(row.uploaded))
        || !validDate(row.createdAt) || !validDate(row.updatedAt)) invalid();
    const { views, likes, uploaded, featured, trending, createdAt, updatedAt } = row;
    return {
        source: "api", id: row._id.toLowerCase(), ...metadata(row),
        ...(row.legacyId !== undefined && { legacyId: row.legacyId }),
        views, likes, uploaded, featured, trending, createdAt, updatedAt, isPublished: row.isPublished,
    };
}

// Local labels are approximate. Do not manufacture counters, dates or server identities.
export function adaptStaticVideo(row) {
    if (!Number.isSafeInteger(row?.id) || row.id < 1
        || (row.featured !== undefined && typeof row.featured !== "boolean")
        || (row.trending !== undefined && typeof row.trending !== "boolean")
        || "_id" in row || typeof row.views !== "string" || !row.views.trim()
        || typeof row.uploaded !== "string" || !row.uploaded.trim()) invalid();
    return {
        source: "static", id: row.id, ...metadata(row),
        views: row.views, uploaded: row.uploaded,
        featured: row.featured === true, trending: row.trending === true,
    };
}
