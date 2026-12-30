function uniqueIds(values) {
    return [...new Set(values.filter((id) => Number.isSafeInteger(id) && id > 0))];
}

export function getStorage(key, fallback = []) {
    try {
        const values = JSON.parse(localStorage.getItem(key));
        if (!Array.isArray(values)) return fallback;

        if (key === "streamly-playlists") {
            return values
                .filter((item) => Number.isSafeInteger(item?.id)
                    && typeof item.name === "string"
                    && (item.description == null || typeof item.description === "string")
                    && Array.isArray(item.videoIds))
                .map((item) => ({ ...item, videoIds: uniqueIds(item.videoIds) }));
        }

        const ids = uniqueIds(values);
        return key === "streamly-recently-watched" ? ids.slice(0, 6) : ids;
    } catch {
        return fallback;
    }
}

export function setStorage(key, data) {
    if (!Array.isArray(data)) return;
    try {
        localStorage.setItem(key, JSON.stringify(data));
    } catch {
        // Keep the in-memory collection usable when storage is blocked or full.
    }
}
