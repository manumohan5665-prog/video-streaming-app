import { useEffect, useEffectEvent, useRef } from "react";
import { useLocation } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { watchEvents } from "../utils/playback";
import { useVideos } from "../context/VideoContext";
import { recordHistory } from "../api/collectionService";

let pending;

function youtubeApi() {
    if (window.YT?.Player) return Promise.resolve(window.YT);
    if (pending) return pending;
    pending = new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = "https://www.youtube.com/iframe_api";
        const previous = window.onYouTubeIframeAPIReady;
        window.onYouTubeIframeAPIReady = () => {
            window.onYouTubeIframeAPIReady = previous;
            resolve(window.YT);
            previous?.();
        };
        script.onerror = () => {
            window.onYouTubeIframeAPIReady = previous;
            pending = undefined;
            reject(new Error("YouTube API unavailable"));
        };
        document.head.append(script);
    });
    return pending;
}

export default function ApiPlayer({ video, setViews, setLoading, setError }) {
    const host = useRef(null);
    const location = useLocation();
    const { request, sessionSignal, isAuthenticated } = useAuth();
    const { addToRecentlyWatched } = useVideos();
    const remember = useEffectEvent(() => {
        if (sessionSignal.aborted) return;
        if (!isAuthenticated) addToRecentlyWatched(video.id);
        else recordHistory(request, sessionSignal, video.id).catch(() => {
            // A lost response may already have incremented history. Never replay it.
        });
    });

    useEffect(() => {
        const url = new URL(video.videoUrl);
        url.searchParams.set("enablejsapi", "1");
        url.searchParams.set("origin", window.location.origin);
        const watch = watchEvents(location, video.id, request, setViews, () => setError(true), remember);
        // YouTube owns and may remove the iframe when its player is destroyed.
        const frame = document.createElement("iframe");
        frame.title = video.title;
        frame.allow = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture";
        frame.allowFullscreen = true;
        frame.onload = () => setLoading(false);
        frame.onerror = watch.events.onError;
        frame.src = url.href;
        host.current.append(frame);
        let player;
        youtubeApi().then(YT => {
            if (frame.isConnected) player = new YT.Player(frame, { events: watch.events });
        }).catch(() => {
            // Leave the plain embed usable if the SDK is blocked. Never infer a view.
        });
        return () => {
            watch.dispose();
            frame.onload = frame.onerror = null;
            player?.destroy();
            frame.remove();
        };
    }, [location, request, video, setViews, setLoading, setError]);

    return <div ref={host} style={{ width: "100%", height: "100%" }} />;
}
