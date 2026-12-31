import { Link, useSearchParams } from "react-router-dom";
import useCatalog from "../hooks/useCatalog";
import { displayUploaded, displayViews, readPage } from "../utils/catalog";
import CatalogResults from "../components/CatalogResults";
import { Flame, Play } from "lucide-react";

function Trending() {
    const [params] = useSearchParams();
    const result = useCatalog("trending", { page: readPage(params) });
    const offset = (readPage(params) - 1) * (result.data?.pagination.limit ?? 0);

    return (
        <main className="page-content">

            <section className="collection-header">
                <p className="section-label">
                    WHAT'S HOT
                </p>

                <h1><Flame size={25}  strokeWidth={2} />Trending</h1>

                <p>
                    Discover the videos everyone is watching right now.
                </p>
            </section>

            <section className="trending-page-section">

                <div className="trending-page-header">
                    <div>
                        <span className="section-label">
                            TRENDING NOW
                        </span>

                        <h2>
                            Popular Videos
                        </h2>
                    </div>

                    <span className="trending-count">
                        {result.data && result.data.pagination.totalVideos + " videos"}
                    </span>
                </div>

                <CatalogResults result={result} label="trending videos">
                    {trendingVideos => (
                        <div className="trending-grid">
                            {trendingVideos.map((video, index) => (
                                <article
                                    key={video.id}
                                    className={`trending-card ${index === 0 ? "trending-card-featured" : ""
                                        }`}
                                >
                                    <Link
                                        to={`/video/${video.id}`}
                                        className="trending-thumbnail"
                                    >
                                        <span className="trending-rank">
                                            #{offset + index + 1}
                                        </span>

                                        <img
                                            src={video.thumbnail}
                                            alt={video.title}
                                            loading="lazy"
                                            decoding="async"
                                        />

                                        <span className="video-duration">
                                            {video.duration}
                                        </span>

                                        <span className="trending-play">
                                            <Play size={18} fill="currentColor" strokeWidth={0} />
                                        </span>
                                    </Link>

                                    <div className="trending-card-info">
                                        <span className="trending-position">
                                            TRENDING #{offset + index + 1}
                                        </span>

                                        <Link
                                            to={`/video/${video.id}`}
                                            className="trending-title"
                                        >
                                            {video.title}
                                        </Link>

                                        <p className="trending-creator">
                                            {video.creator}
                                        </p>

                                        <p className="trending-meta">
                                            {displayViews(video)} views • {displayUploaded(video)}
                                        </p>
                                    </div>
                                </article>
                            ))}
                        </div>
                    )}
                </CatalogResults>
            </section>

        </main>
    );
}

export default Trending;
