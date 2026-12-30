import {
    createContext,
    useCallback,
    useContext,
    useRef,
} from "react";
import useLocalStorage from "../hooks/useLocalStorage";

const VideoContext = createContext();

export function VideoProvider({ children }) {

    // -------------------------
    // FAVOURITES
    // -------------------------

    const [favourites, setFavourites] = useLocalStorage(
        "streamly-favourites",
        []
    );

    const toggleFavourite = useCallback((videoId) => {
        const id = Number(videoId);

        setFavourites((current) =>
            current.includes(id)
                ? current.filter((item) => item !== id)
                : [...current, id]
        );
    }, [setFavourites]);

    const isFavourite = (videoId) => {
        return favourites.includes(Number(videoId));
    };

    // -------------------------
    // WATCH LATER
    // -------------------------

    const [watchLater, setWatchLater] = useLocalStorage(
        "streamly-watch-later",
        []
    );

    const toggleWatchLater = (videoId) => {
        const id = Number(videoId);

        setWatchLater((current) =>
            current.includes(id)
                ? current.filter((item) => item !== id)
                : [...current, id]
        );
    };

    const isWatchLater = (videoId) => {
        return watchLater.includes(Number(videoId));
    };

    // -------------------------
    // PLAYLISTS
    // -------------------------

    const [playlists, setPlaylists] = useLocalStorage(
        "streamly-playlists",
        []
    );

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
        const id = Number(videoId);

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
        const id = Number(videoId);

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

    const [likedVideos, setLikedVideos] = useLocalStorage(
        "streamly-liked-videos",
        []
    );

    const toggleLike = (videoId) => {
        const id = Number(videoId);

        setLikedVideos((current) =>
            current.includes(id)
                ? current.filter((item) => item !== id)
                : [...current, id]
        );
    };

    const isLiked = (videoId) => {
        return likedVideos.includes(Number(videoId));
    };

    // -------------------------
    // RECENT WATCH HISTORY
    // -------------------------
    const [recentlyWatched, setRecentlyWatched] = useLocalStorage(
        "streamly-recently-watched",
        []
    );

    const addToRecentlyWatched = useCallback((videoId) => {
        const id = Number(videoId);

        setRecentlyWatched((current) =>
            current[0] === id ? current : [id, ...current.filter((item) => item !== id)].slice(0, 6)
        );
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

                recentlyWatched,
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