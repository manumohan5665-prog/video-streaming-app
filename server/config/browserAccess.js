const cors = require("cors");

function browserOrigins({ NODE_ENV, CORS_ORIGINS }) {
    const local = !NODE_ENV || NODE_ENV === "development" || NODE_ENV === "test";
    if (CORS_ORIGINS === undefined) return local ? ["http://localhost:5173"] : [];

    const origins = CORS_ORIGINS.split(",").map(entry => {
        const value = entry.trim();
        const invalid = () => { throw new Error("Invalid CORS_ORIGINS configuration"); };
        // Validate the raw authority before URL normalization can remove paths or credentials.
        if (!/^https?:\/\/(?:[a-z0-9.-]+|\[[a-f0-9:]+\])(?::\d+)?$/i.test(value)
            || !URL.canParse(value)) invalid();
        const url = new URL(value);
        const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
        if (!url.hostname.startsWith("[") && url.hostname.split(".").some(label =>
            !label || label.length > 63 || label.startsWith("-") || label.endsWith("-"))) invalid();
        if ((url.protocol !== "https:" && !(local && loopback)) ||
            url.port === "0") invalid();
        return url.origin;
    });
    return [...new Set(origins)];
}

function browserAccess(env) {
    return cors({
        origin: browserOrigins(env),
        allowedHeaders: ["Authorization", "Content-Type"],
        exposedHeaders: ["RateLimit", "RateLimit-Policy", "Retry-After"],
    });
}

module.exports = { browserOrigins, browserAccess };
