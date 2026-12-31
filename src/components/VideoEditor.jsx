import { useEffect, useRef, useState } from "react";
import { adminVideo, fields, saveMetadata } from "../api/adminVideoService";
import { categories } from "../utils/video";
import useApiQuery from "../hooks/useApiQuery";
import { useAuth } from "../hooks/useAuth";

export default function VideoEditor({ id, finish }) {
    const read = useApiQuery(adminVideo, id, "required");
    if (read.status === "loading") return <p role="status">Loading video...</p>;
    if (id && !read.data) return (
        <div className="catalog-error" role="alert">
            Could not open this video.
            <button onClick={read.retry}>Try again</button>
            <button onClick={() => finish()}>Back to library</button>
        </div>
    );
    return <MetadataForm video={read.data} finish={finish} />;
}

const hints = {
    duration: "MM:SS or HH:MM:SS",
    thumbnail: "https://...",
    videoUrl: "https://www.youtube.com/embed/Abc123_XyZ0",
};

function MetadataForm({ video, finish }) {
    const { request, sessionSignal } = useAuth();
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState("");
    const [uncertain, setUncertain] = useState(false);
    const mounted = useRef(false);
    const saving = useRef(false);
    const title = useRef(null);
    useEffect(() => {
        mounted.current = true;
        title.current.focus();
        return () => { mounted.current = false; };
    }, []);

    async function submit(event) {
        event.preventDefault();
        if (saving.current || uncertain) return;
        const values = Object.fromEntries(new FormData(event.currentTarget));
        saving.current = true;
        setBusy(true);
        setMessage("");
        try {
            const saved = await saveMetadata(request, sessionSignal, video, values);
            if (mounted.current && !sessionSignal.aborted) finish(saved);
        } catch (error) {
            if (!mounted.current || sessionSignal.aborted) return;
            if (["validation", "busy"].includes(error.kind)) setMessage(error.message);
            else if (error.status >= 400 && error.status < 500 && error.status !== 408) {
                setMessage(error.status === 429 ? "Too many requests. Try later."
                    : error.status === 403 ? "Administrator access required."
                    : "Save rejected. Check your inputs and access.");
            } else {
                setUncertain(true);
                setMessage("Save unconfirmed. Copy any unsaved text, then check the library before trying again.");
            }
        } finally {
            saving.current = false;
            if (mounted.current) setBusy(false);
        }
    }

    return (
        <>
            <h1 ref={title} tabIndex={-1}>{video ? "Edit video" : "New draft"}</h1>
            <p className="admin-note">{video?.isPublished ? "Changes to this published video are immediately visible."
                : "Drafts are only visible to administrators."} All fields are required.</p>
            <form className="admin-editor" onSubmit={submit} autoComplete="off" aria-busy={busy}>
                {Object.entries(fields).map(([name, label]) => {
                    const props = { name, required: true, disabled: busy, defaultValue: video?.[name] ?? "" };
                    return (
                        <label key={name}>{label}
                            {name === "category" ? <select {...props}>
                                <option value="">Select category</option>
                                {categories.map(item => <option key={item}>{item}</option>)}
                            </select> : name === "description" ? <textarea {...props} rows={6} maxLength={5000} />
                                : <input {...props} placeholder={hints[name]}
                                    type={["thumbnail", "videoUrl"].includes(name) ? "url" : "text"} />}
                        </label>
                    );
                })}
                {message && <p role="alert">{message}</p>}
                <div className="admin-heading">
                    <button type="button" disabled={busy} className="admin-refresh" onClick={() => finish()}>
                        {uncertain ? "Check library" : "Cancel"}
                    </button>
                    <button className="admin-refresh admin-primary" disabled={busy || uncertain}>
                        {busy ? "Saving..." : video ? "Save changes" : "Create draft"}
                    </button>
                </div>
            </form>
        </>
    );
}
