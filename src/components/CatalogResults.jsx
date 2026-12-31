import { useSearchParams } from "react-router-dom";
import { pageParams } from "../utils/catalog";
import EmptyState from "./EmptyState";
import VideoCard from "./VideoCard";
import VideoCardSkeleton from "./VideoCardSkeleton";

export function Pagination({ pagination }) {
    const [params, setParams] = useSearchParams();
    const { currentPage, totalPages, hasNextPage, hasPrevPage } = pagination;
    if (totalPages <= 1 && currentPage === 1) return null;
    function go(page) {
        setParams(pageParams(params, page));
        window.scrollTo(0, 0);
    }
    return (
        <nav className="catalog-pages" aria-label="Video pages">
            {currentPage > totalPages ? (
                <button onClick={() => go(1)}>First page</button>
            ) : (
                <>
                    <button disabled={!hasPrevPage} onClick={() => go(currentPage - 1)}>Previous</button>
                    <span>Page {currentPage} of {totalPages}</span>
                    <button disabled={!hasNextPage || currentPage >= 10000} onClick={() => go(currentPage + 1)}>Next</button>
                </>
            )}
        </nav>
    );
}

export default function CatalogResults({ result, label, children, preview = false, hideEmpty = false }) {
    const { status, data, retry, error } = result;
    if (status === "idle") return null;
    if (status === "loading") return (
        <div className="video-grid" role="status" aria-label={"Loading " + label}>
            {Array.from({ length: hideEmpty ? 1 : 4 }, (_, i) => <VideoCardSkeleton key={i} />)}
        </div>
    );
    if (status === "error") return (
        <div className="catalog-error" role="alert">
            <p>Could not load {label}. {error.status === 429 ? "Too many requests. Try again later." : ""}</p>
            <button onClick={retry}>Try again</button>
        </div>
    );
    const { videos, pagination } = data;
    if (!videos.length && hideEmpty) return null;
    return (
        <>
            {!videos.length ? (
                <EmptyState title="No videos found" message={pagination.currentPage > 1
                    ? "There are no videos on this page." : "No matching videos are available right now."} />
            ) : children ? children(videos, pagination) : (
                <div className="video-grid">
                    {videos.map((video, index) => <VideoCard key={video.id} video={video} priority={index < 3} />)}
                </div>
            )}
            {!preview && <Pagination pagination={pagination} />}
        </>
    );
}
