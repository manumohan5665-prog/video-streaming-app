import { videoReference } from "./guestVideos.js";
import { recordVideoView } from "../api/videoService.js";

export function playbackRoute(id, configured) {
    const ref = videoReference(id);
    const remote = ref?.source === "api";
    return {
        apiId: remote && configured ? ref.id : null,
        localId: ref?.source === "static" ? ref.id : null,
        unconfigured: remote && !configured,
    };
}

export function shareVideoUrl(origin, id) {
    const ref = videoReference(id);
    if (!ref) throw new TypeError("Invalid video ID");
    return new URL("/video/" + ref.id, origin).href;
}

// A router location object survives player remounts. Keep even rejected
// attempts for its lifetime because a timed-out POST may have succeeded.
const attempts = new WeakMap();

// Subscribe only to the current player. Ignore callbacks after teardown,
// including late POST completions when the viewer has already navigated.
export function watchEvents(location, id, request, update, failed, onWatch) {
    let active = true;
    let started = false;
    return {
        events: {
            onStateChange({ data }) {
                if (!active || started || data !== 1) return; // YT.PlayerState.PLAYING
                started = true;
                const first = !attempts.has(location);
                recordWatchOnce(location, id, request).then(
                    ({ views }) => { if (active) update(views); },
                    () => { /* Keep the last confirmed count. Never retry a view. */ },
                );
                if (first) onWatch?.();
            },
            onError() {
                if (active) failed();
                active = false;
            },
        },
        dispose() { active = false; },
    };
}

export function recordWatchOnce(location, id, request) {
    const ref = videoReference(id);
    if (ref?.source !== "api") throw new TypeError("Expected an API video ID");
    const prior = attempts.get(location);
    if (prior) {
        if (prior.id !== ref.id) throw new TypeError("Watch location mismatch");
        return prior.result;
    }
    const result = recordVideoView(request, ref.id);
    attempts.set(location, { id: ref.id, result });
    return result;
}
