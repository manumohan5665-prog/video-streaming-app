import { useEffect, useRef } from "react";
import { NavLink } from "react-router-dom";
import { useVideos } from "../context/VideoContext";
import useCollection from "../hooks/useCollection";
import { useAuth } from "../hooks/useAuth";
import {
    Home,
    Compass,
    Flame,
    Heart,
    History,
    ThumbsUp,
    Clock,
    ListVideo,
    GraduationCap,
    Music,
    Laugh,
    Trophy,
    Plane,
} from "lucide-react";

function Total({ kind, local }) {
    const { isAuthenticated } = useAuth();
    const result = useCollection(kind, 1, 1);
    const total = isAuthenticated ? result.data?.pagination.totalVideos : local;
    return total > 0 ? <span className="sidebar-count">{total}</span> : null;
}

function Sidebar({ isOpen, onClose }) {
    const sidebar = useRef(null);
    useEffect(() => {
        if (isOpen) sidebar.current.querySelector("a")?.focus();
    }, [isOpen]);
    const {
        favourites,
        likedVideos,
        guestHistory,
        watchLater
    } = useVideos();

    return (
        <>
            {isOpen && (
                <div
                    className="sidebar-overlay"
                    onClick={onClose}
                />
            )}

            <aside
                ref={sidebar}
                id="navigation-sidebar"
                onKeyDown={event => {
                    if (isOpen && event.key === "Escape") {
                        onClose();
                        document.getElementById("navigation-toggle")?.focus();
                    }
                }}
                className={`sidebar ${isOpen ? "sidebar-open" : ""}`}
            >

                <nav className="sidebar-section">

                    <NavLink
                        to="/"
                        className="sidebar-link"
                        onClick={onClose}
                    >
                        <span><Home size={19} strokeWidth={2} /></span>
                        <span>Home</span>
                    </NavLink>

                    <NavLink
                        to="/explore"
                        className="sidebar-link"
                        onClick={onClose}
                    >
                        <span><Compass size={19} strokeWidth={2} /></span>
                        <span>Explore</span>
                    </NavLink>

                    <NavLink
                        to="/trending"
                        className="sidebar-link"
                        onClick={onClose}
                    >
                        <span><Flame size={19} strokeWidth={2} /></span>
                        <span>Trending</span>
                    </NavLink>

                </nav>


                <div className="sidebar-section">

                    <h3 className="sidebar-title">
                        LIBRARY
                    </h3>

                    <NavLink
                        to="/favourites"
                        className="sidebar-link"
                        onClick={onClose}
                    >
                        <span><Heart size={19} strokeWidth={2} /></span>
                        <span>Favourites</span>

                        <Total kind="favorites" local={favourites.length} />
                    </NavLink>

                    <NavLink
                        to="/watch-later"
                        className="sidebar-link"
                        onClick={onClose}
                    >
                        <span><Clock size={19} strokeWidth={2} /></span>
                        <span>Watch Later</span>

                        <Total kind="watchLater" local={watchLater.length} />
                    </NavLink>

                    <NavLink to="/likes" className="sidebar-link" onClick={onClose}>
                        <span><ThumbsUp size={19} strokeWidth={2} /></span>
                        <span>Liked videos</span>
                        <Total kind="likes" local={likedVideos.length} />
                    </NavLink>

                    <NavLink to="/history" className="sidebar-link" onClick={onClose}>
                        <span><History size={19} strokeWidth={2} /></span>
                        <span>History</span>
                        <Total kind="history" local={guestHistory.length} />
                    </NavLink>

                    <NavLink
                        to="/playlists"
                        className="sidebar-link"
                        onClick={onClose}
                    >
                        <span><ListVideo size={19} strokeWidth={2} /></span>
                        <span>Playlists</span>
                    </NavLink>

                </div>


                <div className="sidebar-section">

                    <h3 className="sidebar-title">
                        CATEGORIES
                    </h3>

                    <NavLink
                        to="/category/education"
                        className={({ isActive }) =>
                            isActive ? "sidebar-link active" : "sidebar-link"
                        }
                        onClick={onClose}
                    >
                        <span className="sidebar-icon"><GraduationCap size={19} strokeWidth={2} /></span>
                        <span>Education</span>
                    </NavLink>

                    <NavLink
                        to="/category/music"
                        className={({ isActive }) =>
                            isActive ? "sidebar-link active" : "sidebar-link"
                        }
                        onClick={onClose}
                    >
                        <span className="sidebar-icon"><Music size={19} strokeWidth={2} /></span>
                        <span>Music</span>
                    </NavLink>

                    <NavLink
                        to="/category/comedy"
                        className={({ isActive }) =>
                            isActive ? "sidebar-link active" : "sidebar-link"
                        }
                        onClick={onClose}
                    >
                        <span className="sidebar-icon"><Laugh size={19} strokeWidth={2} /></span>
                        <span>Comedy</span>
                    </NavLink>

                    <NavLink
                        to="/category/sports"
                        className={({ isActive }) =>
                            isActive ? "sidebar-link active" : "sidebar-link"
                        }
                        onClick={onClose}
                    >
                        <span className="sidebar-icon"><Trophy size={19} strokeWidth={2} /></span>
                        <span>Sports</span>
                    </NavLink>

                    <NavLink
                        to="/category/travel"
                        className={({ isActive }) =>
                            isActive ? "sidebar-link active" : "sidebar-link"
                        }
                        onClick={onClose}
                    >
                        <span className="sidebar-icon"><Plane size={19} strokeWidth={2} /></span>
                        <span>Travel</span>
                    </NavLink>

                </div>

            </aside>
        </>
    );
}

export default Sidebar;
