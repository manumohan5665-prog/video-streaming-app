import { lazy, Suspense, useState } from "react";
import { BrowserRouter, Routes, Route } from "react-router-dom";

import Navbar from "./components/Navbar";
import Sidebar from "./components/Sidebar";

const Home = lazy(() => import("./pages/Home"));
const Explore = lazy(() => import("./pages/Explore"));
const Trending = lazy(() => import("./pages/Trending"));
const Category = lazy(() => import("./pages/Category"));
const Video = lazy(() => import("./pages/Video"));
const WatchLater = lazy(() => import("./pages/WatchLater"));
const Favourites = lazy(() => import("./pages/Favourites"));
const Playlists = lazy(() => import("./pages/Playlists"));
const PlaylistDetails = lazy(() => import("./pages/PlaylistDetails"));
const NotFound = lazy(() => import("./pages/NotFound"));

function App() {

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const PageLoader = () => (
    <div className="page-loader">
      <div className="page-loader-spinner" />
    </div>
  );

  return (
    <BrowserRouter>

      <Navbar
        onMenuClick={() => setSidebarOpen(!sidebarOpen)}
      />

      <Sidebar
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
      />

      <Suspense fallback={<PageLoader />}>
        <Routes>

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

          <Route
            path="/watch-later"
            element={<WatchLater />}
          />

          <Route
            path="/favourites"
            element={<Favourites />}
          />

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
      </Suspense>


    </BrowserRouter>
  );
}

export default App;