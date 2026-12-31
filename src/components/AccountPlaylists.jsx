import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Folder } from "lucide-react";
import { createPlaylist, deletePlaylist, myPlaylists, publicPlaylists, updatePlaylist } from "../api/playlistService";
import usePlaylist from "../hooks/usePlaylist";
import { PlaylistVideos } from "./PlaylistVideos";
import { useAuth } from "../hooks/useAuth";
import useApiQuery from "../hooks/useApiQuery";
import { pageParams, readPage } from "../utils/catalog";
import { Pagination } from "./CatalogResults";
import EmptyState from "./EmptyState";

function message(error) {
    if (["validation", "busy"].includes(error.kind)) return error.message;
    if (error.status === 404) return "Playlist unavailable.";
    if (error.status === 409) return "This playlist changed. Reload to review the latest version.";
    if (error.status === 429) return "Too many requests. Try again later.";
    if (error.status === 400) return "Check the playlist fields and try again.";
    return "Change unconfirmed. Check your playlists before trying again.";
}

function PlaylistForm({ original, onSaved, onEditing }) {
    const { request, sessionSignal } = useAuth();
    const navigate = useNavigate();
    const [draft, setDraft] = useState({
        name: original?.name ?? "", description: original?.description ?? "",
        visibility: original?.visibility ?? "private",
    });
    const [error, setError] = useState(null);
    const [created, setCreated] = useState(false);
    const [busy, setBusy] = useState(false);
    const locked = useRef(false);
    const mounted = useRef(false);
    useEffect(() => {
        mounted.current = true;
        return () => { mounted.current = false; };
    }, []);

    function change(event) {
        setCreated(false);
        const next = { ...draft, [event.target.name]: event.target.value };
        setDraft(next);
        onEditing?.(Object.keys(next).some(key => next[key] !== original[key]));
    }

    async function submit(event) {
        event.preventDefault();
        if (locked.current || sessionSignal.aborted) return;
        const deleting = event.nativeEvent.submitter?.value === "delete";
        if (deleting && !window.confirm(`Delete “${original.name}” from your account? The videos will remain.`)) return;
        locked.current = true;
        setBusy(true);
        setCreated(false);
        setError(null);
        try {
            if (deleting) await deletePlaylist(request, sessionSignal, original);
            else if (original) await updatePlaylist(request, sessionSignal, original, draft);
            else await createPlaylist(request, sessionSignal, draft);
            if (!mounted.current || sessionSignal.aborted) return;
            if (deleting) navigate("/playlists", { replace: true });
            else {
                if (!original) {
                    setDraft({ name: "", description: "", visibility: "private" });
                    setCreated(true);
                }
                onSaved();
            }
        } catch (failure) {
            if (mounted.current && !sessionSignal.aborted) setError(failure);
        } finally {
            locked.current = false;
            if (mounted.current) setBusy(false);
        }
    }

    return (
        <section className="playlist-create-section">
            <h2>{original ? "Edit playlist" : "Create a Playlist"}</h2>
            <form className="playlist-form account-playlist-form" onSubmit={submit} aria-busy={busy}>
                <input aria-label="Playlist name" name="name" placeholder="Playlist name" value={draft.name}
                    disabled={busy} onChange={change} required />
                <input aria-label="Description" name="description" placeholder="Description (optional)"
                    value={draft.description} disabled={busy} onChange={change} />
                <select aria-label="Visibility" name="visibility" value={draft.visibility} disabled={busy} onChange={change}>
                    <option value="private">Private</option>
                    <option value="public">Public</option>
                </select>
                <button type="submit" disabled={busy}>{original ? "Save changes" : "+ Create Playlist"}</button>
                {original && <button type="submit" value="delete" formNoValidate disabled={busy}>Delete playlist</button>}
            </form>
            {created && <p role="status">Playlist created.</p>}
            {error && (
                <div role="alert" className="catalog-error">
                    {message(error)}
                    {original && <button onClick={onSaved}>Reload and discard edits</button>}
                </div>
            )}
        </section>
    );
}

function ReadState({ result }) {
    if (result.status !== "error") return <p role="status">Loading playlists...</p>;
    if ([400, 404].includes(result.error.status)) return <EmptyState title="Playlist unavailable" />;
    return (
        <div className="catalog-error" role="alert">
            {result.error.status === 429 ? "Too many requests. Try again later." : "Could not load playlists."}
            <button onClick={result.retry}>Try again</button>
        </div>
    );
}

export function AccountPlaylists({ discover = false }) {
    const [params, setParams] = useSearchParams();
    const page = readPage(params);
    const result = useApiQuery(discover ? publicPlaylists : myPlaylists, { page }, discover ? "optional" : "required");
    const { pagination, playlists } = result.data ?? {};
    function saved() {
        if (page !== 1) setParams(pageParams(params, 1));
        else result.retry();
    }
    return (
        <main className="page-content">
            <div className="collection-header">
                <p className="section-label">{discover ? "EXPLORE" : "YOUR LIBRARY"}</p>
                <h1>{discover ? "Public playlists" : "Playlists"}</h1>
                {!discover && <p>New account playlists are private by default.</p>}
                <Link className="playlist-back-link" to={discover ? "/playlists" : "/playlists/public"}>
                    {discover ? "Back to Playlists" : "Explore public playlists"}
                </Link>
            </div>
            {!discover && <PlaylistForm onSaved={saved} />}
            {result.status !== "success" ? <ReadState result={result} /> : (
                <section className="playlist-list-section">
                    <div className="section-heading">
                        <h2>{discover ? "Recently updated" : "Your Playlists"}</h2>
                        <span>{pagination.totalPlaylists} total</span>
                    </div>
                    {!playlists.length && <EmptyState title={page === 1 ? "No playlists yet" : "No playlists on this page"} />}
                    <div className="playlist-grid">
                        {playlists.map(item => (
                            <article className="playlist-card" key={item.id}>
                                <div className="playlist-card-icon"><Folder size={20} /></div>
                                <div className="playlist-card-content">
                                    <h3>{item.name}</h3>
                                    <p>{item.description || "No description"}</p>
                                    <span>{discover ? item.creator : item.visibility} · {item.videoCount} {discover ? "visible" : "saved"}</span>
                                </div>
                                <div className="playlist-card-actions">
                                    <Link className="playlist-open-button" to={"/playlists/" + item.id}>Open</Link>
                                </div>
                            </article>
                        ))}
                    </div>
                    <Pagination pagination={pagination} />
                </section>
            )}
        </main>
    );
}

export function PlaylistDetail({ id }) {
    const result = usePlaylist(id);
    const item = result.data;
    const [editing, setEditing] = useState(null);
    return (
        <main className="page-content">
            <Link to="/playlists" className="playlist-back-link">← Back to Playlists</Link>
            {result.status === "idle" ? <EmptyState title="Playlist not found" /> : !item ? <ReadState result={result} /> : (
                <>
                    <div className="playlist-details-header">
                        <p className="section-label">{item.local ? "GUEST" : item.visibility.toUpperCase()} PLAYLIST</p>
                        <h1>{item.name}</h1>
                        <p>{item.description || "No description"}</p>
                        <span>{item.videos.length} visible {item.videos.length === 1 ? "video" : "videos"}</span>
                    </div>
                    {item.isOwner && <PlaylistForm original={item} onSaved={result.retry}
                        onEditing={dirty => setEditing(dirty ? item : null)} />}
                    {editing === item && (
                        <p>Save before removing videos, or <button className="clear-history-button"
                            onClick={result.retry}>Discard edits</button></p>
                    )}
                    {item.interrupted && (
                        <div className="catalog-error" role="alert">
                            Some saved videos could not load. <button onClick={result.retry}>Retry</button>
                        </div>
                    )}
                </>
            )}
            <PlaylistVideos playlist={item} removalLocked={editing === item} />
        </main>
    );
}
