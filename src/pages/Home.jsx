import Library from "./Library";
import { Link } from "react-router-dom";
import { Play } from "lucide-react";
import VideoCard from "../components/VideoCard";
import CatalogResults from "../components/CatalogResults";
import useCatalog from "../hooks/useCatalog";
import { catalogCategories, displayViews } from "../utils/catalog";

export default function Home() {
    const featured = useCatalog("featured", { limit: 1 });
    const trending = useCatalog("trending", { limit: 5 });
    const latest = useCatalog("list");

    return (
        <main className="page-content">
            <CatalogResults result={featured} label="featured video" preview hideEmpty>
                {([featuredVideo]) => (
                    <section
                        className="home-hero"
                        style={{
                            backgroundImage: `url(${JSON.stringify(featuredVideo.thumbnail)})`,
                        }}
                    >
                        <div className="home-hero-overlay"></div>

                        <div className="home-hero-content">
                            <span className="home-hero-label">
                                FEATURED VIDEO
                            </span>

                            <h1>{featuredVideo.title}</h1>

                            <p>{featuredVideo.description}</p>

                            <div className="home-hero-meta">
                                <span>{featuredVideo.category}</span>
                                <span>•</span>
                                <span>{displayViews(featuredVideo)} views</span>
                                <span>•</span>
                                <span>{featuredVideo.duration}</span>
                            </div>

                            <Link
                                to={`/video/${featuredVideo.id}`}
                                className="home-hero-button"
                            >
                                <Play size={20} strokeWidth={2} /> Watch Now
                            </Link>
                        </div>
                    </section>
                )}
            </CatalogResults>
            <section className="category-section">
                <div className="section-header">
                    <div>
                        <p className="section-label">EXPLORE</p>
                        <h2>Browse Categories</h2>
                    </div>
                </div>
                <div className="category-list">
                    {catalogCategories.map(category => (
                        <Link key={category} className={category === "All" ? "category-button active" : "category-button"}
                            to={category === "All" ? "/explore" : "/category/" + category.toLowerCase()}>
                            {category}
                        </Link>
                    ))}
                </div>
            </section>

            <Library kind="history" preview />

            <section className="home-section">
                <div className="home-section-header">
                    <h2>Trending Now</h2>
                    <Link to="/trending">See All &rarr;</Link>
                </div>
                <CatalogResults result={trending} label="trending videos" preview />
            </section>
            <section className="home-section">
                <div className="home-section-header">
                    <h2>Recommended</h2>
                    <Link to="/explore">See All &rarr;</Link>
                </div>
                <CatalogResults result={latest} label="recommended videos" preview>
                    {items => {
                        const picks = items.filter(video => !video.trending);
                        return (
                            <div className="video-grid">
                                {(picks.length ? picks : items).map(video => <VideoCard key={video.id} video={video} />)}
                            </div>
                        );
                    }}
                </CatalogResults>
            </section>
        </main>
    );
}
