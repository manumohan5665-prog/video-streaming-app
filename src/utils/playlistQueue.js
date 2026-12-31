import { getVideo } from "../api/videoService.js";
import videos from "../data/videos.js";

export function queuePosition(items, id) {
    const index = items.findIndex(video => video.id === id);
    if (index < 0) return null;
    return { index, previous: items[index - 1], next: items[index + 1] };
}

// Only guest playlists mix local numbers and API IDs. Preserve the saved
// order and leave unavailable references in storage for explicit removal.
export async function guestQueue(request, { ids, configured }, signal) {
    const entries = JSON.parse(ids);
    const rows = [];
    let interrupted = false;
    async function resolve(id) {
        if (typeof id === "number") return videos.find(item => item.id === id);
        if (!configured || interrupted) return null;
        try {
            return await getVideo(request, id, signal);
        } catch (error) {
            signal.throwIfAborted();
            if (error.status !== 404) interrupted = true;
            return null;
        }
    }
    for (let start = 0; start < entries.length; start += 4) {
        signal.throwIfAborted();
        rows.push(...await Promise.all(entries.slice(start, start + 4).map(resolve)));
    }
    return { videos: rows.filter(Boolean), missing: entries.filter((_, i) => !rows[i]), interrupted };
}
