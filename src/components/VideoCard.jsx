import { displayUploaded, displayViews } from "../utils/catalog";
import { Link } from "react-router-dom";
import { memo } from "react";
import { Play } from "lucide-react";

function VideoCard({ video, priority = false, playlistId }) {
    const target = "/video/" + video.id + (playlistId ? "?playlist=" + encodeURIComponent(playlistId) : "");
    const handleImageError = (e) => {
        if (e.currentTarget.src.startsWith("https://placehold.co/")) return;
        e.currentTarget.src =
            "https://placehold.co/640x360/181818/ffffff?text=Streamly";
    };
    return (
        <article className="video-card">

            {/* Thumbnail */}

            <Link to={target} className="thumbnail-wrapper">

                <img
                    src={video.thumbnail}
                    alt={video.title}
                    className="video-thumbnail"
                    loading={priority ? "eager" : "lazy"}
                    fetchPriority={priority ? "high" : "low"}
                    decoding="async"
                    width="640"
                    height="360"
                    onError={handleImageError}
                />

                <span className="video-duration">
                    {video.duration}
                </span>

                <span className="thumbnail-play" aria-hidden="true">
                    <Play size={18} fill="currentColor" strokeWidth={0} />
                </span>

            </Link>


            {/* Video Information */}

            <div className="video-info">

                <div className="creator-avatar">
                    {video.creator.charAt(0)}
                </div>

                <div className="video-details">

                    <Link
                        to={target}
                        className="video-title"
                    >
                        {video.title}
                    </Link>

                    <p className="video-creator">
                        {video.creator}
                    </p>

                    <p className="video-meta">
                        {displayViews(video)} views • {displayUploaded(video)}
                    </p>

                </div>

            </div>

        </article>
    );
}

export default memo(VideoCard);
