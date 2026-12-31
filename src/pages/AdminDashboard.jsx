import VideoConfirmation from "../components/VideoConfirmation";
import { useEffect, useRef, useState } from "react";
import VideoEditor from "../components/VideoEditor";
import { adminCatalog } from "../api/adminVideoService";
import { Link, useSearchParams } from "react-router-dom";
import { FilePen, Film, Flame, RefreshCw, Search, Star } from "lucide-react";
import CatalogResults from "../components/CatalogResults";
import EmptyState from "../components/EmptyState";
import { useAuth } from "../hooks/useAuth";
import useApiQuery from "../hooks/useApiQuery";
import useCatalog from "../hooks/useCatalog";
import { dashboardFilters, verifyAdmin } from "../utils/adminDashboard";
import "./AdminDashboard.css";

const feeds = [
    ["list", "Published", Film],
    ["draft", "Drafts", FilePen],
    ["featured", "Featured", Star],
    ["trending", "Trending", Flame],
];

export default function AdminDashboard() {
    const { user } = useAuth();
    const access = useApiQuery(verifyAdmin, user?.role === "admin" ? user.id : null, "required");
    return (
        <main className="page-content admin-dashboard">
            {access.status === "loading" ? <p role="status">Checking administrator access…</p>
                : access.status === "error" && access.error.status !== 403 ? (
                    <div className="catalog-error" role="alert">
                        Could not verify administrator access.
                        <button onClick={access.retry}>Try again</button>
                    </div>
                ) : access.data === true ? <Dashboard refresh={access.retry} />
                    : <EmptyState title="Administrator access required" message="This account cannot open the dashboard."
                        buttonText="Back to Home" buttonTo="/" />}
        </main>
    );
}

function Dashboard({ refresh }) {
    const [revision, setRevision] = useState(0);
    const [editor, setEditor] = useState(null);
    const [notice, setNotice] = useState("");
    const [, navigate] = useSearchParams();
    function finish(video) {
        if (video) {
            if (editor === "new") navigate({ feed: "draft" });
            setNotice(editor === "new" ? "Draft created." : "Video changes saved.");
        }
        setEditor(null);
    }
    if (editor) return <VideoEditor id={editor === "new" ? null : editor} finish={finish} />;
    return <Library key={revision} complete={message => {
        setNotice(message);
        setRevision(value => value + 1);
    }} refresh={refresh} notice={notice} open={id => {
        setNotice("");
        setEditor(id);
        window.scrollTo(0, 0);
    }} />;
}

function Library({ refresh, notice, open, complete }) {
    const feedback = useRef(null);
    useEffect(() => { feedback.current?.focus(); }, [notice]);
    const [confirmation, setConfirmation] = useState(null);
    const [params, setParams] = useSearchParams();
    const { feed, search, page } = dashboardFilters(params);
    const visible = { page, limit: 12 };
    const summary = { page: 1, limit: 1 };
    const list = useApiQuery(adminCatalog, { status: "published", ...(feed === "list" && !search ? visible : summary) });
    const draft = useApiQuery(adminCatalog, { status: "draft", ...(feed === "draft" ? visible : summary) });
    const featured = useCatalog("featured", feed === "featured" ? visible : summary);
    const trending = useCatalog("trending", feed === "trending" ? visible : summary);
    const matches = useCatalog("list", search && search.length <= 100 ? { ...visible, search } : null);
    const results = { list, draft, featured, trending };
    const current = search ? matches : results[feed];

    function submit(event) {
        event.preventDefault();
        const value = new FormData(event.currentTarget).get("search").trim();
        setParams(value ? { search: value } : {});
    }

    return (
        <>
            <div className="admin-heading">
                <div>
                    <p className="section-label">ADMIN DASHBOARD</p>
                    <h1>Video library</h1>
                </div>
                <button className="admin-refresh admin-primary" onClick={() => open("new")}>New draft</button>
                <button className="admin-refresh" onClick={refresh}><RefreshCw size={16} /> Refresh</button>
            </div>
            {notice && <p role="status" ref={feedback} tabIndex={-1}>{notice}</p>}
            <p className="admin-note">Search covers published videos. Featured and trending selections may overlap.</p>
            <div className="admin-totals" role="group" aria-label="Video feeds">
                {feeds.map(([key, label, Icon]) => {
                    const result = results[key];
                    return (
                        <button key={key} aria-pressed={feed === key && !search}
                            onClick={() => setParams(key === "list" ? {} : { feed: key })}>
                            <span><Icon size={17} /> {label}</span>
                            <strong>{result.data?.pagination.totalVideos.toLocaleString() ??
                                (result.status === "error" ? "Unavailable" : "…")}</strong>
                        </button>
                    );
                })}
            </div>
            <form className="explore-search" onSubmit={submit}>
                <input key={params.toString()} name="search" defaultValue={search} maxLength={100}
                    aria-label="Search all published videos" placeholder="Search all published videos" />
                <button aria-label="Search library"><Search size={20} /></button>
            </form>
            <div className="admin-heading">
                <h2>{search ? "Search results" : feed === "draft" ? "Drafts" : feeds.find(([key]) => key === feed)[1] + " videos"}</h2>
                {search && <button className="admin-refresh" onClick={() => setParams({})}>Clear search</button>}
            </div>
            {search.length > 100 ? <p role="alert">Search must be 100 characters or fewer.</p> : (
                <CatalogResults result={current} label={feed === "draft" ? "drafts" : "published videos"}>
                    {videos => (
                        <ul className="admin-videos">
                            {videos.map(video => (
                                <li key={video.id}>
                                    {video.isPublished ? <Link to={"/video/" + video.id}>
                                        <img src={video.thumbnail} alt="" loading="lazy"
                                            onError={event => { event.currentTarget.hidden = true; }} />
                                        <span>
                                            <strong>{video.title}</strong>
                                            <small>{video.creator} · {video.category} · {video.duration}</small>
                                        </span>
                                    </Link> : (
                                        <span><strong>{video.title}</strong>
                                            <small>Draft / {video.creator} / {video.category} / {video.duration}</small>
                                        </span>
                                    )}
                                    <span className="admin-flags">
                                        {video.featured && <span>Featured</span>}
                                        {video.trending && <span>Trending</span>}
                                    </span>
                                    <span className="admin-counts">
                                        {video.views.toLocaleString()} views · {video.likes.toLocaleString()} likes
                                    </span>
                                    <div className="admin-actions" role="group" aria-label={video.title}>
                                        <button className="admin-refresh" aria-label={"Edit " + video.title}
                                            onClick={() => open(video.id)}>Edit</button>
                                        <button className="admin-refresh" onClick={() => setConfirmation({
                                            video, action: video.isPublished ? "unpublish" : "publish",
                                        })}>{video.isPublished ? "Unpublish" : "Publish"}</button>
                                        <button className="admin-refresh admin-danger"
                                            onClick={() => setConfirmation({ video, action: "delete" })}>Delete</button>
                                    </div>
                                </li>
                            ))}
                        </ul>
                    )}
                </CatalogResults>
            )}
            {confirmation && <VideoConfirmation {...confirmation} complete={complete}
                cancel={() => setConfirmation(null)} />}
        </>
    );
}
