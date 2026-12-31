import { getCurrentUser } from "../api/authService.js";
import { readPage } from "./catalog.js";

// This gates the screen. The server remains responsible for every admin operation.
export async function verifyAdmin(request, id, signal) {
    const user = await getCurrentUser(request, id, signal);
    return user.role === "admin";
}

export function dashboardFilters(params) {
    const search = (params.get("search") ?? "").trim();
    const selected = params.get("feed");
    const feed = !search && ["featured", "trending", "draft"].includes(selected) ? selected : "list";
    return { feed, search, page: readPage(params) };
}
