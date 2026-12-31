import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { exploreParams } from "../utils/catalog";
import { useAuth } from "../hooks/useAuth";
import {
  Menu,
  Play,
  Search,
  Bell,
  User,
  UserPlus,
  Flame,
  Music,
  Star,
  LogIn,
  LogOut,
  LayoutDashboard,
} from "lucide-react";

function Navbar({ onMenuClick, sidebarOpen }) {
  const { user, logout } = useAuth();
  const profile = useRef(null);
  const profileButton = useRef(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const searchTerm = location.pathname === "/explore" ? new URLSearchParams(location.search).get("search") : "";

  useEffect(() => {
    if (!profileOpen) return;
    const dismiss = () => setProfileOpen(false);
    const outside = (event) => {
      if (!profile.current?.contains(event.target)) dismiss();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    window.addEventListener("popstate", dismiss);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      window.removeEventListener("popstate", dismiss);
    };
  }, [profileOpen]);

  function closeAccountMenu() {
    setProfileOpen(false);
    profileButton.current?.focus();
  }

  function handleLogout() {
    logout();
    closeAccountMenu();
    navigate("/", { replace: true });
  }

  const handleSearch = (e) => {
    e.preventDefault();

    const search = new FormData(e.currentTarget).get("search");
    navigate({ pathname: "/explore", search: exploreParams({ search }).toString() });
  };

  return (
    <header className="navbar">

      {/* Mobile Menu */}

      <button
        className="menu-button"
        id="navigation-toggle"
        aria-controls="navigation-sidebar"
        aria-expanded={sidebarOpen}
        onClick={onMenuClick}
        aria-label={sidebarOpen ? "Close menu" : "Open menu"}
      >
        <Menu size={22} strokeWidth={2} />
      </button>


      {/* Logo */}

      <div className="navbar-logo">
        <span className="logo-icon"><Play /></span>

        <span className="logo-text">
          VidTube
        </span>
      </div>


      {/* Search */}

      <form className="navbar-search" onSubmit={handleSearch}>
        <input
          type="text"
          aria-label="Search videos"
          placeholder="Search videos..."
          name="search"
          maxLength={100}
          key={location.key}
          defaultValue={searchTerm ?? ""}
        />

        <button type="submit" aria-label="Search">
          <Search size={20} strokeWidth={2} />
        </button>
      </form>


      {/* Actions */}

      <div className="navbar-actions">

        <div className="notification-wrapper">
          <button
            className="icon-button notification-button"
            onClick={() => setNotificationsOpen((prev) => !prev)}
            aria-label="Notifications"
          >
            <Bell size={20} strokeWidth={2} />
            <span className="notification-badge">3</span>
          </button>

          {notificationsOpen && (
            <div className="notification-menu">
              <div className="notification-header">
                <strong>Notifications</strong>
                <span>3 new</span>
              </div>

              <div className="notification-item">
                <div className="notification-icon"><Flame size={20} strokeWidth={3} /></div>
                <div>
                  <strong>Trending now</strong>
                  <p>React tutorials are trending today.</p>
                  <span>5 min ago</span>
                </div>
              </div>

              <div className="notification-item">
                <div className="notification-icon"><Music size={20} strokeWidth={2} /></div>
                <div>
                  <strong>New music</strong>
                  <p>Check out the latest music videos.</p>
                  <span>1 hour ago</span>
                </div>
              </div>

              <div className="notification-item">
                <div className="notification-icon"><Star size={20} strokeWidth={2} /></div>
                <div>
                  <strong>Recommended for you</strong>
                  <p>We found some videos you may like.</p>
                  <span>3 hours ago</span>
                </div>
              </div>

              <button className="notification-view-all">
                View all notifications
              </button>
            </div>
          )}
        </div>

        <div className="profile" ref={profile} onKeyDown={(event) => {
          if (profileOpen && event.key === "Escape") closeAccountMenu();
        }}>
          <button
            ref={profileButton}
            type="button"
            className="profile-button"
            aria-label="Account menu"
            aria-expanded={profileOpen}
            aria-controls={profileOpen ? "account-options" : undefined}
            onClick={() => {
              setNotificationsOpen(false);
              setProfileOpen((prev) => !prev);
            }}
          >
            <div className="profile-avatar">
              <User size={18} strokeWidth={2} />
            </div>
          </button>

          {profileOpen && (
            <div className="profile-menu" id="account-options">
              {!user ? (
                <>
                  <Link to="/login" className="profile-menu-item" onClick={() => setProfileOpen(false)}>
                    <LogIn size={18} /> Sign in
                  </Link>
                  <Link to="/signup" className="profile-menu-item" onClick={() => setProfileOpen(false)}>
                    <UserPlus size={18} /> Create account
                  </Link>
                </>
              ) : (
                <>
                  <div className="profile-menu-header">
                    <div className="profile-menu-avatar">{Array.from(user.name)[0]}</div>
                    <div style={{ overflowWrap: "anywhere" }}>
                      <strong>{user.name}</strong>
                      <span>Signed in</span>
                    </div>
                  </div>
                  <div className="profile-menu-divider" />
                  {user.role === "admin" && (
                    <Link to="/admin" className="profile-menu-item" onClick={closeAccountMenu}>
                      <LayoutDashboard size={18} /> Admin dashboard
                    </Link>
                  )}
                  <Link to="/profile" className="profile-menu-item" onClick={closeAccountMenu}>
                    <User size={18} /> My profile
                  </Link>
                  <button type="button" className="profile-menu-item" onClick={handleLogout}>
                    <LogOut size={18} /> Sign out
                  </button>
                </>
              )}
            </div>
          )}
        </div>

      </div>

    </header>
  );
}

export default Navbar;
