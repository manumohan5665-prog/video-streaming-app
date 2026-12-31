import { useLayoutEffect, useRef, useState } from "react";
import { useAuth } from "../hooks/useAuth";
import { changeVideoState } from "../api/adminVideoService";

const actions = {
    publish: {
        label: "Publish",
        description: "Anyone will be able to browse and watch this video. Publishing again does not restore removed playlist entries.",
        success: "Video published. Find it under Published.",
    },
    unpublish: {
        label: "Unpublish",
        description: "This moves the video to Drafts and removes it from all account playlists. Likes, favourites, Watch Later and history are retained. Republishing will not restore playlist entries.",
        success: "Video unpublished and removed from account playlists.",
    },
    delete: {
        label: "Delete permanently",
        description: "This permanently deletes the VidTube video record, all playlist entries, likes, favourites, Watch Later entries and watch history for this video. This cannot be undone.",
        success: "Video and related account records deleted.",
    },
};

function failure(error) {
    if (["stale", "preflight"].includes(error.kind)) return error.message;
    if (error.kind === "busy") return "Another video change is in progress.";
    if (error.status === 403) return "Administrator access required.";
    if (error.status === 404) return "This video is no longer available.";
    if (error.status === 429) return "Too many requests. Try again later.";
    if ([400, 401, 409].includes(error.status)) return "Change rejected. Review the library before trying again.";
    return "Outcome unconfirmed. Check the refreshed library before trying again. No automatic retry was sent.";
}

export default function VideoConfirmation({ video, action, cancel, complete }) {
    const { request, sessionSignal } = useAuth();
    const dialog = useRef(null);
    const pending = useRef(false);
    const [busy, setBusy] = useState(false);
    const { label, description, success } = actions[action];

    // Close before React removes the dialog so the browser can restore focus.
    useLayoutEffect(() => {
        const element = dialog.current;
        element.showModal();
        return () => element.close();
    }, []);

    async function confirm() {
        if (pending.current) return;
        pending.current = true;
        setBusy(true);
        let notice = success;
        try {
            await changeVideoState(request, sessionSignal, video, action);
        } catch (error) {
            notice = failure(error);
        }
        if (dialog.current && !sessionSignal.aborted) complete(notice);
    }

    return (
        <dialog ref={dialog} className="admin-confirm" aria-labelledby="action-title"
            aria-describedby="action-description" onCancel={event => {
                event.preventDefault();
                if (!pending.current) cancel();
            }}>
            <h2 id="action-title">{label} &ldquo;{video.title}&rdquo;?</h2>
            <p className="admin-note">{video.creator} / {video.duration} / {video.isPublished ? "Published" : "Draft"}</p>
            <p id="action-description">{description}</p>
            <div className="admin-actions">
                <button className="admin-refresh" disabled={busy} onClick={cancel}>Cancel</button>
                <button className="admin-refresh admin-primary" disabled={busy} onClick={confirm}>
                    {busy ? "Working..." : label}
                </button>
            </div>
        </dialog>
    );
}
