import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { deleteHistory } from "../api/collectionService";
import { setInteraction } from "../api/interactionService";
import { getVideo } from "../api/videoService";
import { Pagination } from "../components/CatalogResults";
import EmptyState from "../components/EmptyState";
import VideoCard from "../components/VideoCard";
import VideoCardSkeleton from "../components/VideoCardSkeleton";
import { useVideos } from "../context/VideoContext";
import videos from "../data/videos";
import useApiQuery from "../hooks/useApiQuery";
import { useAuth } from "../hooks/useAuth";
import { apiCatalog } from "../hooks/useCatalog";
import useCollection from "../hooks/useCollection";
import { pageParams, readPage } from "../utils/catalog";

const collections = {
    favorites: ["Favourites", "favourites", "toggleFavourite", "favorite"],
    watchLater: ["Watch Later", "watchLater", "toggleWatchLater", "watchLater"],
    likes: ["Liked videos", "likedVideos", "toggleLike", "like"],
    history: ["Watch history", "guestHistory", "removeRecent"],
};

function GuestCard({ id }) {
    const remote = typeof id === "string";
    const result = useApiQuery(getVideo, remote && apiCatalog ? id : null, "public");
    const video = remote ? result.data : videos.find(item => item.id === id);
    if (result.status === "loading") return <VideoCardSkeleton />;
    if (video) return <VideoCard video={video} />;
    return (
        <div className="catalog-error">
            Video unavailable
            {result.status === "error" && <button onClick={result.retry}>Try again</button>}
        </div>
    );
}

export default function Library({ kind, preview = false }) {
    const { sessionSignal, request, isAuthenticated } = useAuth();
    const guest = useVideos();
    const [title, key, removeLocal, action] = collections[kind];
    const [params, setParams] = useSearchParams();
    const page = preview ? 1 : readPage(params);
    const limit = preview ? 6 : 12;
    const result = useCollection(kind, page, limit);
    const [pending, setPending] = useState(null);
    const [failure, setFailure] = useState(null);
    const lock = useRef(null);
    const busy = pending === sessionSignal;
    const local = guest[key];
    const total = isAuthenticated ? result.data?.pagination.totalVideos : local.length;
    const pages = total === undefined ? undefined : Math.ceil(total / limit);
    const pagination = result.data?.pagination ?? {
        currentPage: page, totalPages: pages, hasNextPage: page < pages, hasPrevPage: page > 1,
    };
    const rows = isAuthenticated ? result.data?.videos ?? []
        : local.slice((page - 1) * limit, page * limit).map(id => ({ id }));

    useEffect(() => {
        if (!preview && pages !== undefined && page > Math.max(1, pages)) {
            setParams(pageParams(params, Math.max(1, pages)), { replace: true });
        }
    }, [page, pages, params, preview, setParams]);

    async function remove(id) {
        if (lock.current === sessionSignal || sessionSignal.aborted) return;
        if (id === null && !window.confirm(isAuthenticated
            ? "Clear your entire account watch history, including unavailable videos? This cannot be undone."
            : "Clear all guest watch history on this browser? Your account history will stay unchanged.")) return;
        if (!isAuthenticated) {
            if (id === null) guest.clearRecentlyWatched();
            else guest[removeLocal](id);
            return;
        }
        lock.current = sessionSignal;
        setPending(sessionSignal);
        setFailure(null);
        try {
            if (kind === "history") await deleteHistory(request, sessionSignal, id);
            else await setInteraction(request, sessionSignal, id, action, false);
        } catch {
            if (!sessionSignal.aborted) setFailure(sessionSignal);
        } finally {
            if (lock.current === sessionSignal) {
                lock.current = null;
                setPending(null);
            }
        }
    }

    if (preview && total === 0) return null;
    const Wrapper = preview ? "section" : "main";
    const Heading = preview ? "h2" : "h1";
    return (
        <Wrapper className={preview ? "home-section" : "page-content"}>
            <div className={preview ? "home-section-header" : "collection-header"}>
                <div>
                    <span className="section-label">{preview ? "YOUR HISTORY" : "YOUR LIBRARY"}</span>
                    <Heading>{preview ? "Continue Watching" : title}</Heading>
                </div>
                <div className="section-header-actions">
                    {preview && <Link to="/history">See all &rarr;</Link>}
                    {kind === "history" && total > 0 && (
                        <button className="clear-history-button" disabled={busy} onClick={() => remove(null)}>
                            Clear history
                        </button>
                    )}
                </div>
            </div>
            {failure === sessionSignal && <p role="alert">Change unconfirmed. Check the refreshed list before trying again.</p>}
            {result.status === "error" ? (
                <div className="catalog-error" role="alert">
                    <p>Could not load {title.toLowerCase()}. {result.error.status === 429 && "Try again later."}</p>
                    <button onClick={result.retry}>Try again</button>
                </div>
            ) : result.status === "loading" ? (
                <div className="video-grid" role="status" aria-label={"Loading " + title}>
                    <VideoCardSkeleton />
                </div>
            ) : (
                <>
                    {total === 0 && <EmptyState title={"No videos in " + title} buttonText="Explore Videos" buttonTo="/explore" />}
                    <div className="video-grid">
                        {rows.map(row => (
                            <div key={row.id} className="library-item">
                                {isAuthenticated ? <VideoCard video={row} /> : <GuestCard id={row.id} />}
                                {!preview && (
                                    <div className="library-item-actions">
                                        {row.watchCount && <span>Watched {row.watchCount} {row.watchCount === 1 ? "time" : "times"}</span>}
                                        <button disabled={busy} className="clear-history-button"
                                            aria-label={"Remove " + (row.title ?? "video") + " from " + title}
                                            onClick={() => remove(row.id)}>Remove</button>
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>
                    {!preview && total > 0 && <Pagination pagination={pagination} />}
                </>
            )}
        </Wrapper>
    );
}
