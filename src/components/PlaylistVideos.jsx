import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ListPlus, Play } from "lucide-react";
import { changeMembership, myPlaylists } from "../api/playlistService";
import { collectionChanges } from "../api/collectionService";
import { useAuth } from "../hooks/useAuth";
import useApiQuery from "../hooks/useApiQuery";
import usePlaylist from "../hooks/usePlaylist";
import { useVideos } from "../context/VideoContext";
import VideoCard from "./VideoCard";
import EmptyState from "./EmptyState";

function useMembership() {
    const { request, sessionSignal } = useAuth();
    const lock = useRef(false);
    const [busy, setBusy] = useState(false);
    const [feedback, setFeedback] = useState(null);
    const notice = feedback?.session === sessionSignal ? feedback.message : "";
    const setNotice = message => setFeedback({ session: sessionSignal, message });

    async function change(playlist, videoId, add) {
        if (lock.current || sessionSignal.aborted) return;
        lock.current = true;
        setBusy(true);
        setNotice("");
        try {
            await changeMembership(request, sessionSignal, playlist, videoId, add);
            setNotice(add ? "Video added." : "Video removed.");
        } catch (error) {
            if (sessionSignal.aborted) return;
            if (error.status === 409) setNotice("Playlist changed or full. Check the latest membership.");
            else if (error.status === 404) setNotice("Playlist, video or membership unavailable.");
            else if (error.status === 429) setNotice("Too many requests. Try again later.");
            else setNotice("Change unconfirmed. Check membership before trying again.");
        } finally {
            lock.current = false;
            setBusy(false);
            // Re-read the affected queue, including after an uncertain write.
            collectionChanges(sessionSignal, "playlist:" + playlist.id).refresh();
        }
    }
    return { busy, notice, change, clear: () => setNotice("") };
}

export function PlaylistChooser({ videoId, queue }) {
    const [open, setOpen] = useState(false);
    return (
        <>
            <button className="video-action-button" type="button" aria-label="Add to playlist"
                aria-expanded={open} onClick={() => setOpen(!open)}>
                <ListPlus size={18} />
            </button>
            {open && <ChooserPanel videoId={videoId} queue={queue} />}
        </>
    );
}

function ChooserPanel({ videoId, queue }) {
    const [page, setPage] = useState(1);
    const [selected, setSelected] = useState("");
    const list = useApiQuery(myPlaylists, { page }, "required");
    const same = selected && selected === queue.id;
    const selectedDetail = usePlaylist(same ? null : selected);
    const detail = same ? queue : selectedDetail;
    const { busy, notice, change, clear } = useMembership();
    const item = detail.data;
    const present = item?.videos.some(video => video.id === videoId);
    const full = !present && item?.videos.length >= 100;
    const pagination = list.data?.pagination;
    function go(next) {
        setSelected("");
        clear();
        setPage(next);
    }
    return (
        <div className="playlist-chooser">
            {list.status === "loading" && <span role="status">Loading playlists...</span>}
            {list.status === "error" && <button onClick={list.retry}>Retry playlists</button>}
            {list.data && (
                <>
                    <select aria-label="Choose playlist" disabled={busy} value={selected}
                        onChange={event => { clear(); setSelected(event.target.value); }}>
                        <option value="">Choose playlist</option>
                        {list.data.playlists.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
                    </select>
                    {pagination.hasPrevPage && <button disabled={busy} onClick={() => go(page - 1)}>Previous playlists</button>}
                    {pagination.hasNextPage && <button disabled={busy} onClick={() => go(page + 1)}>More playlists</button>}
                    <Link to="/playlists">Create playlist</Link>
                </>
            )}
            {selected && detail.status === "loading" && <span role="status">Checking membership...</span>}
            {detail.status === "error" && <button onClick={detail.retry}>Playlist unavailable. Retry</button>}
            {item?.isOwner && (
                <button disabled={busy || full} onClick={() => change(item, videoId, !present)}>
                    {present ? "Remove from playlist" : full ? "Playlist full (100 videos)" : "Add video"}
                </button>
            )}
            {item && !item.isOwner && <span>Playlist unavailable.</span>}
            <span role="status">{notice}</span>
        </div>
    );
}

export function PlaylistVideos({ playlist, removalLocked = false }) {
    const { removeFromPlaylist } = useVideos();
    const { busy, change, notice } = useMembership();
    if (!playlist) return null;
    const { videos, id, local, isOwner, missing = [] } = playlist;
    return (
        <>
            {videos.length > 0 ? (
                <Link className="play-playlist-button" to={`/video/${videos[0].id}?playlist=${id}`}>
                    <Play size={20} /> Play All
                </Link>
            ) : <EmptyState title="No visible videos" message="There are no available videos in this playlist." />}
            {notice && <p role="status">{notice}</p>}
            <div className="video-grid">
                {videos.map(video => (
                    <div className="playlist-video-item" key={video.id}>
                        <VideoCard video={video} playlistId={id} />
                        {(local || isOwner) && (
                            <button className="remove-playlist-video" disabled={busy || removalLocked}
                                onClick={() => local ? removeFromPlaylist(id, video.id) : change(playlist, video.id, false)}>
                                Remove from Playlist
                            </button>
                        )}
                    </div>
                ))}
                {missing.map(videoId => (
                    <div key={videoId}>
                        Video unavailable
                        <button className="remove-playlist-video" onClick={() => removeFromPlaylist(id, videoId)}>
                            Remove from Playlist
                        </button>
                    </div>
                ))}
            </div>
        </>
    );
}
