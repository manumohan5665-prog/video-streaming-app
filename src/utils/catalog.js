import { categories, formatUploaded, formatViews } from "./video.js";

export const catalogCategories = ["All", ...categories];

export function readPage(params) {
    const value = params.get("page");
    return params.getAll("page").length === 1 && /^[1-9]\d*$/.test(value) && Number(value) <= 10000
        ? Number(value) : 1;
}

export function pageParams(params, page) {
    const next = new URLSearchParams(params);
    if (page > 1) next.set("page", String(page));
    else next.delete("page");
    return next;
}

export function exploreParams({ search = "", category = "All", sort = "newest" }) {
    const params = new URLSearchParams();
    if (search.trim()) params.set("search", search.trim());
    if (category !== "All") params.set("category", category);
    if (sort !== "newest") params.set("sort", sort);
    return params;
}

export function exploreFilters(params) {
    const category = params.get("category")?.toLowerCase();
    const sort = params.get("sort");
    return {
        search: (params.get("search") ?? "").trim(),
        category: catalogCategories.find(name => name.toLowerCase() === category) ?? "All",
        sort: ["mostViewed", "oldest", "titleAZ", "titleZA"].includes(sort) ? sort : "newest",
        page: readPage(params),
    };
}

export function apiFilters({ sort, ...filters }) {
    return { ...filters, sort: sort === "mostViewed" ? "popular" : sort === "oldest" ? "oldest" : "latest" };
}

export function titleOrder(videos, sort) {
    const direction = sort === "titleZA" ? -1 : 1;
    return [...videos].sort((a, b) => direction * a.title.localeCompare(b.title));
}

// The server cannot sort by title. Only a complete result set is safe to sort locally.
export function needsNarrowerSearch(sort, data) {
    return (sort === "titleAZ" || sort === "titleZA") && !!data &&
        data.count < data.pagination.totalVideos;
}

export function displayViews(video) {
    return video.source === "api" ? formatViews(video.views) : video.views;
}

export function displayUploaded(video) {
    return video.source === "api" ? formatUploaded(video.uploaded) : video.uploaded;
}

function viewCount(label) {
    return parseFloat(label) * (label.endsWith("M") ? 1000000 : label.endsWith("K") ? 1000 : 1);
}

export function staticCatalog(records, feed, { page = 1, limit = 12, category, search = "", sort }) {
    const term = search.trim().toLowerCase();
    let matches = records.filter(video =>
        (feed === "list" || video[feed]) &&
        (!category || category === "All" || video.category === category) &&
        [video.title, video.description, video.creator].some(text => text.toLowerCase().includes(term))
    );
    if (sort === "mostViewed") matches.sort((a, b) => viewCount(b.views) - viewCount(a.views));
    if (sort === "titleAZ" || sort === "titleZA") matches = titleOrder(matches, sort);
    if (sort === "newest") matches.sort((a, b) => b.id - a.id);
    if (sort === "oldest") matches.sort((a, b) => a.id - b.id);
    const totalVideos = matches.length;
    const totalPages = Math.ceil(totalVideos / limit);
    const videos = matches.slice((page - 1) * limit, page * limit);
    return {
        videos, count: videos.length,
        pagination: { currentPage: page, limit, totalVideos, totalPages,
            hasNextPage: page < totalPages, hasPrevPage: totalPages > 0 && page > 1 },
    };
}
