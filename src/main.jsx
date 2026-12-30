import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import "./index.css";

import App from "./App.jsx";
import AuthProvider from "./context/AuthProvider.jsx";

import { VideoProvider } from "./context/VideoContext.jsx";
import ErrorBoundary from "./components/ErrorBoundary.jsx";


createRoot(
  document.getElementById("root")
).render(

  <StrictMode>

    <ErrorBoundary>
      <AuthProvider>
        <VideoProvider>
          <App />
        </VideoProvider>
      </AuthProvider>
    </ErrorBoundary>

  </StrictMode>

);
