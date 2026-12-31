import { endpoints, isObjectId } from "../config/api.js";
import { adaptApiVideo, categories, isCounter, isTitle } from "../utils/video.js";
import { ApiError } from "./ApiError.js";

function invalidQuery() {
    throw new ApiError("request", "Invalid catalog parameters.");
}

function invalidResponse() {
    throw new ApiError("response", "Invalid catalog response.");
}

function videoId(id) {
    if (!isObjectId(id)) throw new ApiError("request", "Invalid video ID.");
    return id.toLowerCase();
}

function positive(value, max) {
    if (typeof value === "string" && /^[1-9]\d*$/.test(value.trim())) value = Number(value);
    if (!Number.isSafeInteger(value) || value < 1 || value > max) invalidQuery();
    return value;
}

function catalogQuery(options, feed) {
    const allowed = feed ? ["page", "limit"] : ["page", "limit", "search", "category", "sort"];
    if (!options || typeof options !== "object" || Object.getPrototypeOf(options) !== Object.prototype
        || Object.keys(options).some(key => !allowed.includes(key))) invalidQuery();
    const { page = 1, limit = 12, search = "", category = "", sort = "" } = options;
    const query = { page: positive(page, 10000), limit: positive(limit, 50) };
    if (feed) return query;
    if ([search, category, sort].some(value => typeof value !== "string") || search.trim().length > 100) invalidQuery();
    if (search.trim()) query.search = search.trim();
    const name = category.trim().toLowerCase();
    if (name && name !== "all") {
        query.category = categories.find(item => item.toLowerCase() === name);
        if (!query.category) invalidQuery();
    }
    const order = sort.trim().toLowerCase();
    if (order) {
        if (!["latest", "oldest", "popular"].includes(order)) invalidQuery();
        query.sort = order;
    }
    return query;
}

export function readPage(data, query, feed, adapt = adaptApiVideo) {
    if (data?.success !== true || !Array.isArray(data.videos) || data.count !== data.videos.length
        || data.count > query.limit || !data.pagination) invalidResponse();
    const { currentPage, limit, totalVideos, totalPages, hasNextPage, hasPrevPage } = data.pagination;
    if (currentPage !== query.page || limit !== query.limit || !isCounter(totalVideos)
        || totalPages !== Math.ceil(totalVideos / limit)
        || hasNextPage !== (currentPage < totalPages)
        || hasPrevPage !== (totalPages > 0 && currentPage > 1)
        || data.count > Math.max(0, totalVideos - (currentPage - 1) * limit)) invalidResponse();

    const videos = data.videos.map(adapt);
    if (new Set(videos.map(video => video.id)).size !== videos.length
        || videos.some(video => (feed && !video[feed]) || (query.category && video.category !== query.category))) {
        invalidResponse();
    }
    return {
        videos, count: data.count,
        pagination: { currentPage, limit, totalVideos, totalPages, hasNextPage, hasPrevPage },
    };
}

async function fetchPage(request, options, signal, feed) {
    const query = catalogQuery(options, feed);
    const data = await request(endpoints.videos[feed || "list"], { auth: "public", query, signal });
    return readPage(data, query, feed);
}

export function listVideos(request, options = {}, signal) {
    return fetchPage(request, options, signal);
}

export function getTrendingVideos(request, options = {}, signal) {
    return fetchPage(request, options, signal, "trending");
}

export function getFeaturedVideos(request, options = {}, signal) {
    return fetchPage(request, options, signal, "featured");
}

export async function getVideo(request, id, signal) {
    const expected = videoId(id);
    const data = await request(endpoints.videos.detail(expected), { auth: "public", signal });
    if (data?.success !== true) invalidResponse();
    const video = adaptApiVideo(data.video);
    if (video.id !== expected) invalidResponse();
    return video;
}

// A view is a non-idempotent, bodyless POST. Never retry or replace the detail record.
export async function recordVideoView(request, id, signal) {
    const expected = videoId(id);
    const data = await request(endpoints.videos.view(expected), { method: "POST", auth: "public", signal });
    const video = data?.video;
    if (data?.success !== true || !isObjectId(video?._id) || video._id.toLowerCase() !== expected
        || !isTitle(video.title) || !isCounter(video.views)) invalidResponse();
    return { id: expected, views: video.views };
}
