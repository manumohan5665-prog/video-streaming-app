import { useParams } from "react-router-dom";
import { PlaylistDetail } from "../components/AccountPlaylists";
import { useAuth } from "../hooks/useAuth";

export default function PlaylistDetails() {
    const { id } = useParams();
    const { user } = useAuth();
    return <PlaylistDetail key={JSON.stringify([id, user?.id])} id={id} />;
}
