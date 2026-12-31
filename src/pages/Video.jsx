import { useEffect, useEffectEvent, useState } from "react";
import {
    Link,
    useParams,
    useSearchParams, useNavigate
} from "react-router-dom";

import { getVideo } from "../api/videoService";
import ApiPlayer from "../components/ApiPlayer";
import AccountInteractions from "../components/AccountInteractions";
import useApiQuery from "../hooks/useApiQuery";
import useCatalog, { apiCatalog } from "../hooks/useCatalog";
import { useAuth } from "../hooks/useAuth";
import { displayUploaded, displayViews } from "../utils/catalog";
import CatalogResults from "../components/CatalogResults";
import videos from "../data/videos";
import { playbackRoute, shareVideoUrl } from "../utils/playback";
import { PlaylistChooser } from "../components/PlaylistVideos";
import usePlaylist from "../hooks/usePlaylist";
import { queuePosition } from "../utils/playlistQueue";
import VideoCard from "../components/VideoCard";
import { useVideos } from "../context/VideoContext";
import {
    ThumbsUp,
    Heart,
    Bookmark,
    ListPlus,
    Share2,
    Clapperboard,
    ChevronLeft,
    ChevronRight,
    TriangleAlert,
    Play,
} from "lucide-react";

function Video() {
    const { id } = useParams();

    const { apiId, localId, unconfigured } = playbackRoute(id, apiCatalog);
    const detail = useApiQuery(getVideo, apiId, "public");
    const video = apiId ? detail.data : videos.find(item => item.id === localId);

    if (detail.status === "loading") {
        return <main className="page-content"><p role="status">Loading video...</p></main>;
    }
    if (detail.status === "error" && ![400, 404].includes(detail.error.status)) {
        return (
            <main className="page-content">
                <div className="catalog-error" role="alert">
                    <p>{detail.error.status === 429 ? "Too many requests. Try again later." : "Could not load this video."}</p>
                    <button onClick={detail.retry}>Try again</button>
                    <Link to="/explore">Back to Explore</Link>
                </div>
            </main>
        );
    }

    if (!video) {
        return (
            <main className="page-content">

                <div className="empty-state">

                    <div className="empty-icon">
                        <Clapperboard size={18} strokeWidth={2} />
                    </div>

                    <h2>
                        Video not found
                    </h2>

                    <p>
                        {unconfigured ? "The video API is not configured." : "This video is unavailable."}
                    </p>

                    <Link
                        to="/explore"
                        className="back-button"
                    >
                        Back to Explore
                    </Link>

                </div>

            </main>
        );
    }

    return <VideoPlayer key={video.id} video={video} />;
}

function VideoPlayer({ video }) {
    const [searchParams] = useSearchParams();

    const navigate = useNavigate();

    const remote = video.source === "api";
    const { isAuthenticated, user } = useAuth();
    const guestControls = !remote || !isAuthenticated;
    const playlistId = searchParams.get("playlist");
    const queue = usePlaylist(playlistId);

    const {
        toggleFavourite,
        toggleWatchLater,
        isFavourite,
        isWatchLater,
        playlists,
        addToPlaylist,
        removeFromPlaylist,
        toggleLike,
        isLiked,
        addToRecentlyWatched,
    } = useVideos();

    const rememberStaticVisit = useEffectEvent(() => {
        if (!isAuthenticated) addToRecentlyWatched(video.id);
    });

    useEffect(() => {
        if (!remote) rememberStaticVisit();
    }, [video.id, remote]);

    useEffect(() => {
        window.scrollTo(0, 0);
    }, [video.id]);

    const currentPlaylist = queue.data;
    const playlistVideos = currentPlaylist?.videos ?? [];
    const position = queuePosition(playlistVideos, video.id);
    const previousVideo = position?.previous;
    const nextVideo = position?.next;

    const handleShare = async () => {
        const shareUrl = shareVideoUrl(window.location.origin, video.id);

        try {
            if (navigator.share) {
                await navigator.share({
                    title: video.title,
                    text: `Watch "${video.title}" on Streamly`,
                    url: shareUrl,
                });
            } else {
                await navigator.clipboard.writeText(shareUrl);

                alert("Video link copied to clipboard!");
            }
        } catch (error) {
            if (error.name !== "AbortError") {
                alert("Unable to share this video.");
            }
        }
    };

    const [playerLoading, setPlayerLoading] = useState(true);
    const [playerError, setPlayerError] = useState(false);
    const [views, setViews] = useState(video.views);

    const [showPlaylistMenu, setShowPlaylistMenu] = useState(false);

    return (
        <main className="page-content">



            {/* Video Player */}

            {queue.status === "loading" && <p role="status">Loading playlist...</p>}
            {queue.status === "error" && (
                <div className="catalog-error" role="alert">
                    Playlist unavailable. <button onClick={queue.retry}>Retry</button>
                </div>
            )}
            {currentPlaylist?.interrupted && (
                <div className="catalog-error" role="alert">
                    Some saved videos could not load. <button onClick={queue.retry}>Retry</button>
                </div>
            )}
            {currentPlaylist && !position && (
                <p role="status">This video is outside the current playlist. <Link to={"/playlists/" + currentPlaylist.id}>Open playlist</Link></p>
            )}
            {position && (
                <div className="playlist-player-bar">
                    <div className="playlist-player-info">
                        <span>PLAYING FROM</span>
                        <strong>{currentPlaylist.name}</strong>
                    </div>

                    <div className="playlist-player-controls">
                        <button
                            type="button"
                            className="playlist-nav-button"
                            disabled={!previousVideo}
                            onClick={() => {
                                if (previousVideo) {
                                    navigate(
                                        `/video/${previousVideo.id}?playlist=${playlistId}`
                                    );
                                }
                            }}
                        >
                            <ChevronLeft size={18} strokeWidth={2} /> Previous
                        </button>

                        <span>
                            {position.index + 1} / {playlistVideos.length}
                        </span>

                        <button
                            type="button"
                            className="playlist-nav-button"
                            disabled={!nextVideo}
                            onClick={() => {
                                if (nextVideo) {
                                    navigate(
                                        `/video/${nextVideo.id}?playlist=${playlistId}`
                                    );
                                }
                            }}
                        >
                            <ChevronRight size={18} strokeWidth={2} /> Next
                        </button>
                    </div>
                </div>
            )}

            <section className="video-player-container">

                {playerLoading && !playerError && (
                    <div className="player-loading">
                        <div className="player-spinner"></div>
                        <p>Loading video...</p>
                    </div>
                )}

                {playerError ? (
                    <div className="player-error">
                        <div className="player-error-icon"><TriangleAlert size={18} strokeWidth={2} /></div>

                        <h3>Unable to load video</h3>

                        <p>
                            Something went wrong while loading this video.
                        </p>

                        <button
                            type="button"
                            className="player-retry-button"
                            onClick={() => {
                                setPlayerError(false);
                                setPlayerLoading(true);
                            }}
                        >
                            Try Again
                        </button>
                    </div>
                ) : remote ? (
                    <ApiPlayer video={video} setViews={setViews} setLoading={setPlayerLoading} setError={setPlayerError} />
                ) : (
                    <iframe
                        src={video.videoUrl}
                        title={video.title}
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowFullScreen
                        onLoad={() => setPlayerLoading(false)}
                        onError={() => {
                            setPlayerLoading(false);
                            setPlayerError(true);
                        }}
                    />
                )}

            </section>


            {/* Video Information */}

            <section className="video-page-info">

                <h1 className="video-page-title">
                    {video.title}
                </h1>


                <div className="video-page-meta">

                    <div>

                        <strong>
                            {video.creator}
                        </strong>

                        <p>
                            {displayViews({ ...video, views })} views • {displayUploaded(video)}
                        </p>

                    </div>


                    <div className="video-actions">
                        {!guestControls && <AccountInteractions id={video.id} />}
                        {!guestControls && <PlaylistChooser key={user.id} videoId={video.id}
                            queue={{ ...queue, id: playlistId?.toLowerCase() }} />}
                        {guestControls && (
                            <>
                                {[
                                    ["Like", ThumbsUp, isLiked, toggleLike],
                                    ["Favourite", Heart, isFavourite, toggleFavourite],
                                    ["Watch later", Bookmark, isWatchLater, toggleWatchLater],
                                ].map(([label, Icon, selected, toggle]) => {
                                    const active = selected(video.id);
                                    return (
                                        <button
                                            key={label}
                                            type="button"
                                            aria-label={label}
                                            aria-pressed={active}
                                            className={active ? "video-action-button active" : "video-action-button"}
                                            onClick={() => toggle(video.id)}
                                        >
                                            <Icon size={18} fill={active ? "currentColor" : "none"} strokeWidth={2} />
                                        </button>
                                    );
                                })}

                                {/* PLAYLIST */}
                                {!isAuthenticated && <div className="playlist-action">
                                    <button
                                        type="button"
                                        className="video-action-button"
                                        aria-label="Add to playlist"
                                        aria-expanded={showPlaylistMenu}
                                        onClick={() => setShowPlaylistMenu((prev) => !prev)}
                                    >
                                        <ListPlus size={18} strokeWidth={2} />
                                    </button>

                                    {showPlaylistMenu && (
                                        <div className="playlist-menu">
                                            <div className="playlist-menu-title">
                                                Add to Playlist
                                            </div>

                                            {playlists.length === 0 ? (
                                                <div className="playlist-menu-empty">
                                                    <p>No playlists yet.</p>

                                                    <Link to="/playlists">
                                                        Create Playlist
                                                    </Link>
                                                </div>
                                            ) : (
                                                playlists.map((playlist) => {
                                                    const alreadyAdded =
                                                        playlist.videoIds.includes(video.id);

                                                    return (
                                                        <button
                                                            type="button"
                                                            key={playlist.id}
                                                            className={
                                                                alreadyAdded
                                                                    ? "playlist-menu-item added"
                                                                    : "playlist-menu-item"
                                                            }
                                                            onClick={() => {
                                                                if (alreadyAdded) {
                                                                    removeFromPlaylist(
                                                                        playlist.id,
                                                                        video.id
                                                                    );
                                                                } else {
                                                                    addToPlaylist(
                                                                        playlist.id,
                                                                        video.id
                                                                    );
                                                                }
                                                            }}
                                                        >
                                                            <span>
                                                                {alreadyAdded ? "✓" : <Play size={18} strokeWidth={2} />}
                                                            </span>

                                                            <span>{playlist.name}</span>

                                                            {alreadyAdded && (
                                                                <small>Added</small>
                                                            )}
                                                        </button>
                                                    );
                                                })
                                            )}
                                        </div>
                                    )}
                                </div>}
                            </>
                        )}

                        <button
                            type="button"
                            aria-label="Share video"
                            className="video-action-button"
                            onClick={handleShare}
                        >
                            <Share2 size={18} strokeWidth={2} />
                        </button>

                    </div>

                </div>


                {/* Description */}

                <div className="video-description">

                    <p>
                        {video.description}
                    </p>

                </div>

            </section>


            {/* Recommended Videos */}

            <RelatedVideos video={video} />
        </main>
    );
}

function RelatedVideos({ video }) {
    const remote = video.source === "api";
    const result = useCatalog("list", remote ? { category: video.category } : null);
    const items = (remote ? result.data?.videos ?? [] : videos).filter(item => item.id !== video.id);
    if (!items.length && (!remote || result.status === "success")) return null;

    return (
        <section className="related-videos-section">
            <h2>Recommended for You</h2>
            {remote ? (
                <CatalogResults result={result} label="related videos" preview>
                    {() => <RelatedGrid items={items} />}
                </CatalogResults>
            ) : <RelatedGrid items={items} />}
        </section>
    );
}

function RelatedGrid({ items }) {
    return (
        <div className="video-grid">
            {items.map(item => <VideoCard key={item.id} video={item} />)}
        </div>
    );
}

export default Video;
