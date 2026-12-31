import { useSyncExternalStore } from "react";
import { isObjectId } from "../config/api";
import { collectionChanges } from "../api/collectionService";
import { playlistDetail } from "../api/playlistService";
import { guestQueue } from "../utils/playlistQueue";
import { useVideos } from "../context/VideoContext";
import { useAuth } from "./useAuth";
import { apiCatalog } from "./useCatalog";
import useApiQuery from "./useApiQuery";

function usePlaylistVersion(id) {
    const { sessionSignal } = useAuth();
    const changes = collectionChanges(sessionSignal, "playlist:" + id);
    return useSyncExternalStore(changes.subscribe, changes.snapshot);
}

export default function usePlaylist(id) {
    const { isAuthenticated } = useAuth();
    const { playlists } = useVideos();
    const remote = isObjectId(id) ? id.toLowerCase() : null;
    const version = usePlaylistVersion(remote);
    const local = !remote && !isAuthenticated && playlists.find(item => String(item.id) === id);
    const detail = useApiQuery(playlistDetail, remote
        ? { id: remote, signedIn: isAuthenticated, includeVideos: true, version } : null, "optional");
    const guest = useApiQuery(guestQueue, local
        ? { ids: JSON.stringify(local.videoIds), configured: apiCatalog } : null, "public");
    if (!local) return detail;
    return guest.data ? { ...guest, data: { ...local, ...guest.data, local: true } } : guest;
}
