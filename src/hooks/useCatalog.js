import { getFeaturedVideos, getTrendingVideos, listVideos } from "../api/videoService";
import videos from "../data/videos";
import { staticCatalog } from "../utils/catalog";
import useApiQuery from "./useApiQuery";

const loaders = { list: listVideos, featured: getFeaturedVideos, trending: getTrendingVideos };
export const apiCatalog = Boolean(import.meta.env.VITE_API_BASE_URL?.trim());

// Only an absent configuration selects static data. API errors and empty
// results must never reveal a local substitute for an unavailable video.
export default function useCatalog(feed, options = {}) {
    const result = useApiQuery(loaders[feed], apiCatalog ? options : null, "public");
    if (apiCatalog || !options) return result;
    return { status: "success", data: staticCatalog(videos, feed, options) };
}
