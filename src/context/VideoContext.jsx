import {
    createContext,
    useCallback,
    useContext,
    useMemo,
    useRef,
} from "react";
import useLocalStorage from "../hooks/useLocalStorage";
import { rememberVideo, toggleId, videoReference } from "../utils/guestVideos";

const VideoContext = createContext();

export function VideoProvider({ children }) {

    // -------------------------
    // FAVOURITES
    // -------------------------

    const [favourites, setFavourites] = useLocalStorage("streamly-favourites");

    const toggleFavourite = useCallback((videoId) => {
        const ref = videoReference(videoId);
        if (ref) setFavourites(current => toggleId(current, ref.id));
    }, [setFavourites]);

    const isFavourite = (videoId) => {
        return favourites.includes(videoReference(videoId)?.id);
    };

    // -------------------------
    // WATCH LATER
    // -------------------------

    const [watchLater, setWatchLater] = useLocalStorage("streamly-watch-later");

    const toggleWatchLater = (videoId) => {
        const ref = videoReference(videoId);
        if (ref) setWatchLater(current => toggleId(current, ref.id));
    };

    const isWatchLater = (videoId) => {
        return watchLater.includes(videoReference(videoId)?.id);
    };

    // -------------------------
    // PLAYLISTS
    // -------------------------

    const [playlists, setPlaylists] = useLocalStorage("streamly-playlists");

    const lastPlaylistId = useRef(0);

    const createPlaylist = (name, description = "") => {
        lastPlaylistId.current = Math.max(Date.now(), lastPlaylistId.current + 1);
        const newPlaylist = {
            id: lastPlaylistId.current,
            name,
            description,
            videoIds: [],
            createdAt: new Date().toISOString(),
        };

        setPlaylists((current) => [...current, newPlaylist]);

        return newPlaylist;
    };

    const deletePlaylist = (playlistId) => {
        setPlaylists((current) =>
            current.filter((playlist) => playlist.id !== playlistId)
        );
    };

    const addToPlaylist = (playlistId, videoId) => {
        const ref = videoReference(videoId);
        if (!ref) return;
        const { id } = ref;

        setPlaylists((current) =>
            current.map((playlist) => {
                if (playlist.id !== playlistId) {
                    return playlist;
                }

                if (playlist.videoIds.includes(id)) {
                    return playlist;
                }

                return {
                    ...playlist,
                    videoIds: [...playlist.videoIds, id],
                };
            })
        );
    };

    const removeFromPlaylist = (playlistId, videoId) => {
        const ref = videoReference(videoId);
        if (!ref) return;
        const { id } = ref;

        setPlaylists((current) =>
            current.map((playlist) => {
                if (playlist.id !== playlistId) {
                    return playlist;
                }

                return {
                    ...playlist,
                    videoIds: playlist.videoIds.filter(
                        (videoId) => videoId !== id
                    ),
                };
            })
        );
    };

    // -------------------------
    // LIKED VIDEOS
    // -------------------------

    const [likedVideos, setLikedVideos] = useLocalStorage("streamly-liked-videos");

    const toggleLike = (videoId) => {
        const ref = videoReference(videoId);
        if (ref) setLikedVideos(current => toggleId(current, ref.id));
    };

    const isLiked = (videoId) => {
        return likedVideos.includes(videoReference(videoId)?.id);
    };

    // -------------------------
    // RECENT WATCH HISTORY
    // -------------------------
    const [recentlyWatched, setRecentlyWatched] = useLocalStorage("streamly-recently-watched");
    const visibleHistory = useMemo(() => recentlyWatched.slice(0, 6), [recentlyWatched]);

    const addToRecentlyWatched = useCallback((videoId) => {
        const ref = videoReference(videoId);
        if (ref) setRecentlyWatched(current => rememberVideo(current, ref.id));
    }, [setRecentlyWatched]);

    // -------------------------
    // CLEAR WATCH HISTORY
    // -------------------------
    const clearRecentlyWatched = useCallback(() => {
        setRecentlyWatched([]);
    }, [setRecentlyWatched]);

    return (
        

        <VideoContext.Provider
            value={{
                favourites,
                watchLater,
                playlists,
                likedVideos,

                toggleFavourite,
                toggleWatchLater,
                isFavourite,
                isWatchLater,

                createPlaylist,
                deletePlaylist,
                addToPlaylist,
                removeFromPlaylist,

                toggleLike,
                isLiked,

                recentlyWatched: visibleHistory,
                guestHistory: recentlyWatched,
                removeRecent: id => setRecentlyWatched(current => current.filter(item => item !== id)),
                addToRecentlyWatched,
                clearRecentlyWatched,
            }}
        >
            {children}
        </VideoContext.Provider>
    );
}

export const useVideos = () => {
    return useContext(VideoContext);
};
