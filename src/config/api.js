// Keep validation lazy so the static UI can build and run before deployment.
export function normalizeApiBase(value, development = false) {
    if (typeof value !== "string" || !value.trim()) {
        throw new Error("VITE_API_BASE_URL is missing.");
    }

    const base = value.trim().replace(/\/+$/, "");
    // Check the raw path before URL parsing can resolve traversal or backslashes.
    if (!/^https?:\/\/[^/?#@\\%\s]+\/api$/i.test(base) || !URL.canParse(base)) {
        throw new Error("Expected an HTTP(S) origin and /api without credentials, query or fragment.");
    }

    const url = new URL(base);
    if (url.pathname !== "/api" || url.port === "0") {
        throw new Error("Invalid API port or /api path.");
    }
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if (url.protocol !== "https:" && !(development && local)) {
        throw new Error("HTTPS is required outside local development.");
    }
    return url.origin + url.pathname;
}

export function createApiConfig(value, development = false) {
    const base = normalizeApiBase(value, development);
    return {
        rootUrl: new URL("/", base).href,
        apiUrl: (path) => joinApiPath(base, path),
    };
}

function joinApiPath(base, path) {
    // Accept only the literal route segment alphabet used by this backend.
    if (typeof path !== "string" || !/^[a-z0-9-]+(?:\/[a-z0-9-]+)*$/i.test(path)
        || /^api(?:\/|$)/i.test(path)) {
        throw new Error("Expected a relative endpoint without an API prefix.");
    }
    return base + "/" + path;
}

export function getApiConfig() {
    return createApiConfig(import.meta.env?.VITE_API_BASE_URL, import.meta.env?.DEV);
}

export function isObjectId(id) {
    return typeof id === "string" && /^[a-f0-9]{24}$/i.test(id);
}

function objectId(id) {
    if (!isObjectId(id)) {
        throw new Error("Expected a 24-character hexadecimal ObjectId.");
    }
    return id;
}

const video = (id) => "videos/" + objectId(id);
const playlist = (id) => "playlists/" + objectId(id);

export const endpoints = {
    system: { health: "health" },
    auth: {
        signup: "auth/signup",
        login: "auth/login",
        me: "auth/me",
        profile: "auth/profile",
        changePassword: "auth/change-password",
    },
    adminVideos: { list: "admin/videos", detail: id => "admin/" + video(id) },
    videos: {
        list: "videos",
        trending: "videos/trending",
        featured: "videos/featured",
        detail: video,
        view: (id) => video(id) + "/view",
    },
    interactions: {
        status: (id) => video(id) + "/interactions",
        like: (id) => video(id) + "/like",
        favorite: (id) => video(id) + "/favorite",
        watchLater: (id) => video(id) + "/watch-later",
        history: (id) => video(id) + "/history",
    },
    collections: {
        likes: "users/me/likes",
        favorites: "users/me/favorites",
        watchLater: "users/me/watch-later",
        history: "users/me/history",
        historyItem: (id) => "users/me/history/" + objectId(id),
    },
    playlists: {
        create: "playlists",
        mine: "playlists/me",
        public: "playlists/public",
        detail: playlist,
        member: (id, videoId) => playlist(id) + "/videos/" + objectId(videoId),
    },
};
