import test from "node:test";
import assert from "node:assert/strict";
import videos from "../src/data/videos.js";
import {
    apiFilters, displayUploaded, displayViews, exploreFilters, exploreParams, needsNarrowerSearch,
    pageParams, readPage, staticCatalog, titleOrder,
} from "../src/utils/catalog.js";

test("Explore preserves literal queries through navbar, URL and API filters", () => {
    const params = exploreParams({ search: "  A + B & C%  ", category: "Music", sort: "mostViewed" });
    assert.equal(params.toString(), "search=A+%2B+B+%26+C%25&category=Music&sort=mostViewed");
    assert.deepEqual(apiFilters(exploreFilters(params)), {
        search: "A + B & C%", category: "Music", sort: "popular", page: 1,
    });
});

test("sorting and filters start a fresh page while page navigation preserves filters", () => {
    const old = new URLSearchParams("search=Art&category=music&sort=oldest&page=3");
    const next = pageParams(old, 4);
    assert.equal(readPage(old), 3);
    assert.equal(exploreFilters(next).category, "Music");
    assert.equal(apiFilters(exploreFilters(next)).sort, "oldest");
    assert.equal(next.get("search"), "Art");
    assert.equal(next.get("page"), "4");
    assert.equal(pageParams(next, 1).has("page"), false);
    assert.equal(exploreParams({ ...exploreFilters(next), sort: "newest" }).toString(), "search=Art&category=Music");
});

test("invalid and duplicate page values cannot reach the catalog API", () => {
    for (const input of ["page=0", "page=01", "page=1e2", "page=2&page=3", "page=10001", "page=-1"]) {
        assert.equal(readPage(new URLSearchParams(input)), 1);
    }
    assert.equal(readPage(new URLSearchParams("page=10000")), 10000);
});

test("deep links default unsupported filter values safely", () => {
    const defaults = exploreFilters(new URLSearchParams("category=constructor&sort=unknown"));
    assert.deepEqual(defaults, { category: "All", sort: "newest", search: "", page: 1 });
    assert.equal(exploreParams(defaults).toString(), "");
    assert.equal(apiFilters(defaults).sort, "latest");
});

test("numeric server metadata and legacy labels render independently", () => {
    const remote = { source: "api", views: 1200000, uploaded: null };
    assert.equal(displayViews(remote), "1.2M");
    assert.equal(displayUploaded(remote), "Upload date unavailable");
    assert.equal(displayViews(videos[0]), videos[0].views);
    assert.equal(displayUploaded(videos[0]), videos[0].uploaded);
});

test("local feeds keep the established hero and trending order", () => {
    assert.equal(staticCatalog(videos, "featured", { limit: 1 }).videos[0].id, 1);
    assert.deepEqual(staticCatalog(videos, "trending", {}).videos, videos.filter(video => video.trending));
    assert.equal(staticCatalog([], "featured", {}).videos.length, 0);
});

test("local matching includes title, creator and description", () => {
    for (const search of ["React", "CODE ACADEMY", "beginner-friendly"]) {
        assert.ok(staticCatalog(videos, "list", { search, category: "Education" }).videos.includes(videos[0]));
    }
    assert.equal(staticCatalog(videos, "list", { search: "React", category: "Travel" }).count, 0);
});

test("local sorting happens before pagination without mutating records", () => {
    const rows = Object.freeze([videos[1], videos[0], videos[2]]);
    assert.deepEqual(staticCatalog(rows, "list", { sort: "mostViewed", limit: 2 }).videos.map(row => row.id), [3, 1]);
    const last = staticCatalog(rows, "list", { sort: "oldest", limit: 2, page: 2 });
    assert.deepEqual(last.videos.map(row => row.id), [3]);
    assert.equal(last.pagination.hasNextPage, false);
    assert.equal(last.pagination.hasPrevPage, true);
    assert.equal(staticCatalog(rows, "list", { sort: "newest" }).videos[0].id, 3);
});

test("title ordering copies the complete input", () => {
    const rows = Object.freeze([{ title: "Bravo" }, { title: "Alpha" }]);
    assert.equal(titleOrder(rows, "titleAZ")[0].title, "Alpha");
    assert.equal(titleOrder(rows, "titleZA")[0].title, "Bravo");
    assert.equal(rows[0].title, "Bravo");
});

test("alphabetical options never sort a partial server page as the entire catalog", () => {
    const partial = { count: 12, pagination: { totalVideos: 25 } };
    for (const sort of ["titleAZ", "titleZA"]) {
        assert.equal(needsNarrowerSearch(sort, partial), true);
        assert.equal(needsNarrowerSearch(sort, { ...partial, count: 25 }), false);
        assert.equal(needsNarrowerSearch(sort, null), false);
    }
    assert.equal(needsNarrowerSearch("mostViewed", partial), false);
});
