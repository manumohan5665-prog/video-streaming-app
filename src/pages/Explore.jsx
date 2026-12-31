import { useEffect, useRef } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import { Search } from "lucide-react";
import CatalogResults from "../components/CatalogResults";
import VideoCard from "../components/VideoCard";
import useCatalog, { apiCatalog } from "../hooks/useCatalog";
import { apiFilters, catalogCategories, exploreFilters, exploreParams, needsNarrowerSearch, titleOrder } from "../utils/catalog";

export default function Explore() {
    const [params, setParams] = useSearchParams();
    const location = useLocation();
    const filters = exploreFilters(params);
    const { search, category, sort } = filters;
    const input = useRef(null);
    const timer = useRef(null);
    const tooLong = search.length > 100;
    const result = useCatalog("list", tooLong ? null : apiCatalog ? apiFilters(filters) : filters);
    const byTitle = sort === "titleAZ" || sort === "titleZA";
    const incomplete = needsNarrowerSearch(sort, result.data);

    // Discard an unsubmitted draft on navigation, including Back and Forward.
    useEffect(() => {
        const field = input.current;
        const focused = document.activeElement === field;
        if (!focused || field.value.trim() !== search) field.value = search;
        return () => clearTimeout(timer.current);
    }, [location.key, search]);

    function change(values = {}) {
        clearTimeout(timer.current);
        const next = exploreParams({ category, sort, search: input.current.value, ...values });
        if (next.toString() !== params.toString()) setParams(next);
    }

    return (
        <main className="page-content">
            <div className="explore-header">
                <p className="section-label">DISCOVER</p>
                <h1>Explore Videos</h1>
                <p className="explore-description">Find videos, creators and topics you enjoy.</p>
            </div>
            <form className="explore-search" onSubmit={event => {
                event.preventDefault();
                change();
            }}>
                <input ref={input} defaultValue={search} type="text" maxLength={100}
                    aria-label="Search the catalog" placeholder="Search videos..."
                    onChange={() => {
                        clearTimeout(timer.current);
                        timer.current = setTimeout(change, 300);
                    }} />
                <button aria-label="Submit catalog search"><Search size={20} strokeWidth={2} /></button>
            </form>
            <div className="explore-filters">
                <div className="category-list">
                    {catalogCategories.map(name => (
                        <button key={name} className={name === category ? "category-button active" : "category-button"}
                            aria-pressed={name === category} onClick={() => change({ category: name })}>
                            {name}
                        </button>
                    ))}
                </div>
                <div className="sort-container">
                    <label htmlFor="sort">Sort by</label>
                    <select id="sort" value={sort} onChange={event => change({ sort: event.target.value })}>
                        <option value="newest">Newest</option>
                        <option value="mostViewed">Most Viewed</option>
                        <option value="oldest">Oldest</option>
                        <option value="titleAZ">Title A-Z</option>
                        <option value="titleZA">Title Z-A</option>
                    </select>
                </div>
                <button className="clear-filters-button" onClick={() => {
                    input.current.value = "";
                    change({ category: "All", sort: "newest" });
                }}>Clear Filters</button>
            </div>
            <div className="explore-results-header">
                <div>
                    <h2>{category === "All" ? "All Videos" : category}</h2>
                    {search && !tooLong && <p className="results-search-text">Results for "{search}"</p>}
                </div>
                {result.data && <span role="status">{result.data.pagination.totalVideos} videos</span>}
            </div>
            {tooLong && <p role="alert">Use at most 100 characters for search.</p>}
            {incomplete ? (
                <div className="catalog-error" role="status">
                    <p>Title sorting needs all results on one page. Narrow your search or choose another sort.</p>
                    <button onClick={() => change({ sort: "newest" })}>Show newest</button>
                </div>
            ) : (
                <CatalogResults result={result} label="videos">
                    {items => (
                        <div className="video-grid">
                            {(byTitle && apiCatalog ? titleOrder(items, sort) : items).map(video => (
                                <VideoCard key={video.id} video={video} />
                            ))}
                        </div>
                    )}
                </CatalogResults>
            )}
        </main>
    );
}
