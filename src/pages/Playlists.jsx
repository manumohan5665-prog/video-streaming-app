import { useState } from "react";
import { Link } from "react-router-dom";
import { useVideos } from "../context/VideoContext";
import EmptyState from "../components/EmptyState";
import { Folder, Play } from "lucide-react";
import { useAuth } from "../hooks/useAuth";
import { AccountPlaylists } from "../components/AccountPlaylists";
import { apiCatalog } from "../hooks/useCatalog";

function Playlists({ discover = false }) {
    const { user } = useAuth();
    if (discover) return <AccountPlaylists discover />;
    return user ? <AccountPlaylists key={user.id} /> : <GuestPlaylists />;
}

function GuestPlaylists() {
    const {
        playlists,
        createPlaylist,
        deletePlaylist,
    } = useVideos();

    const [name, setName] = useState("");
    const [description, setDescription] = useState("");

    const handleCreatePlaylist = (e) => {
        e.preventDefault();

        if (!name.trim()) {
            return;
        }

        createPlaylist(name.trim(), description.trim());

        setName("");
        setDescription("");
    };

    return (
        <main className="page-content">
            <div className="collection-header">
                <p className="section-label">YOUR LIBRARY</p>

                <h1>Playlists</h1>

                <p>
                    Create and organize your favourite videos.
                </p>
                {apiCatalog && <Link className="playlist-back-link" to="/playlists/public">Explore public playlists</Link>}
            </div>

            {/* Create Playlist */}
            <section className="playlist-create-section">
                <h2>Create a Playlist</h2>

                <form
                    className="playlist-form"
                    onSubmit={handleCreatePlaylist}
                >
                    <input
                        type="text"
                        aria-label="Playlist name"
                        placeholder="Playlist name"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                    />

                    <input
                        type="text"
                        aria-label="Description (optional)"
                        placeholder="Description (optional)"
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                    />

                    <button type="submit">
                        + Create Playlist
                    </button>
                </form>
            </section>

            {/* Playlist List */}
            <section className="playlist-list-section">
                <div className="section-heading">
                    <h2>Your Playlists</h2>

                    <span>
                        {playlists.length} playlist
                        {playlists.length !== 1 ? "s" : ""}
                    </span>
                </div>

                {playlists.length > 0 ? (
                    <div className="playlist-grid">
                        {playlists.map((playlist) => (
                            <article
                                className="playlist-card"
                                key={playlist.id}
                            >
                                <div className="playlist-card-icon">
                                    <Play size={20} strokeWidth={2}/>
                                </div>

                                <div className="playlist-card-content">
                                    <h3>{playlist.name}</h3>

                                    <p>
                                        {playlist.description ||
                                            "No description"}
                                    </p>

                                    <span>
                                        {playlist.videoIds.length} video
                                        {playlist.videoIds.length !== 1
                                            ? "s"
                                            : ""}
                                    </span>
                                </div>

                                <div className="playlist-card-actions">
                                    <Link
                                        to={`/playlists/${playlist.id}`}
                                        className="playlist-open-button"
                                    >
                                        Open
                                    </Link>

                                    <button
                                        className="playlist-delete-button"
                                        onClick={() => {
                                            if (window.confirm("Delete this guest playlist from this browser?")) {
                                                deletePlaylist(playlist.id);
                                            }
                                        }}
                                    >
                                        Delete
                                    </button>
                                </div>
                            </article>
                        ))}
                    </div>
                ) : (
                    <EmptyState
                        icon=<Folder size={20} strokeWidth={2}/>
                        title="No playlists yet"
                        message="Create your first playlist to organize your videos."
                    />
                )}
            </section>
        </main>
    );
}

export default Playlists;
