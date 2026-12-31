import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { BrowserRouter, Routes, Route, useNavigate, useLocation } from "react-router-dom";
import { useAuth } from "./hooks/useAuth";
import { reauthenticationTarget } from "./utils/authRoutes";

import Navbar from "./components/Navbar";
import Sidebar from "./components/Sidebar";
import ProtectedRoute from "./components/ProtectedRoute";

const Home = lazy(() => import("./pages/Home"));
const Signup = lazy(() => import("./pages/Signup"));
const Login = lazy(() => import("./pages/Login"));
const Profile = lazy(() => import("./pages/Profile"));
const AdminDashboard = lazy(() => import("./pages/AdminDashboard"));
const Explore = lazy(() => import("./pages/Explore"));
const Trending = lazy(() => import("./pages/Trending"));
const Category = lazy(() => import("./pages/Category"));
const Video = lazy(() => import("./pages/Video"));
const WatchLater = lazy(() => import("./pages/WatchLater"));
const Favourites = lazy(() => import("./pages/Favourites"));
const Library = lazy(() => import("./pages/Library"));
const Playlists = lazy(() => import("./pages/Playlists"));
const PlaylistDetails = lazy(() => import("./pages/PlaylistDetails"));
const NotFound = lazy(() => import("./pages/NotFound"));

const PageLoader = () => (
  <div className="page-loader">
    <div className="page-loader-spinner" />
  </div>
);

function AccountBoundary({ children }) {
  const { changed } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const redirected = useRef(false);
  const redirect = reauthenticationTarget(changed, pathname);
  useEffect(() => {
    if (redirect && !redirected.current) navigate(redirect, { replace: true });
    redirected.current = !!redirect;
  }, [redirect, navigate]);
  return redirect ? null : children;
}

function App() {

  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <BrowserRouter>

      <Navbar
        sidebarOpen={sidebarOpen}
        onMenuClick={() => setSidebarOpen(open => !open)}
      />

      <Sidebar
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
      />

      <Suspense fallback={<PageLoader />}>
        <AccountBoundary>
        <Routes>
          <Route element={<ProtectedRoute guestOnly />}>
            <Route path="/signup" element={<Signup />} />
            <Route path="/login" element={<Login />} />
          </Route>
          <Route element={<ProtectedRoute fallback={<PageLoader />} />}>
            <Route path="/profile" element={<Profile />} />
            <Route path="/admin" element={<AdminDashboard />} />
          </Route>

          <Route
            path="/"
            element={<Home />}
          />

          <Route
            path="/explore"
            element={<Explore />}
          />

          <Route
            path="/trending"
            element={<Trending />} />

          <Route
            path="/video/:id"
            element={<Video />}
          />

          <Route path="/likes" element={<Library kind="likes" />} />
          <Route path="/history" element={<Library kind="history" />} />
          <Route
            path="/watch-later"
            element={<WatchLater />}
          />

          <Route
            path="/favourites"
            element={<Favourites />}
          />

          <Route path="/playlists/public" element={<Playlists discover />} />
          <Route
            path="/playlists/:id"
            element={<PlaylistDetails />}
          />

          <Route
            path="/playlists"
            element={<Playlists />}
          />

          <Route
            path="/category/:category"
            element={<Category />}
          />

          <Route
            path="*"
            element={<NotFound />}
          />

        </Routes>
        </AccountBoundary>
      </Suspense>


    </BrowserRouter>
  );
}

export default App;
