import { endpoints, getApiConfig } from "../config/api.js";
import { ApiError, httpError } from "./ApiError.js";

const methods = ["GET", "POST", "PUT", "PATCH", "DELETE"];
const modes = ["public", "optional", "required"];

function requestUrl(getConfig, path, query) {
    let config;
    try {
        config = getConfig();
    } catch {
        throw new ApiError("configuration", "Check VITE_API_BASE_URL.");
    }
    try {
        const url = new URL(config.apiUrl(path));
        if (query != null) url.search = new URLSearchParams(query).toString();
        return url.href;
    } catch {
        throw new ApiError("request", "Invalid API endpoint or query.");
    }
}

function jsonBody(body) {
    try {
        const json = JSON.stringify(body);
        if (json !== undefined) return json;
    } catch {
        // Serialization failures can contain private input.
    }
    throw new ApiError("request", "Expected a JSON request body.");
}

async function parseResponse(response) {
    const { status } = response;
    if (response.type === "opaqueredirect" || response.redirected || (status >= 300 && status < 400)) {
        throw new ApiError("redirect", "Unexpected API redirect.", status || null);
    }
    if (status === 204) return null;
    const text = await response.text();
    let data = null;
    if (text.trim()) {
        const mime = response.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase();
        if (mime === "application/json" || mime?.endsWith("+json")) {
            try {
                data = JSON.parse(text);
            } catch {
                if (response.ok) throw new ApiError("response", "Invalid JSON response.", status);
            }
        } else if (response.ok) {
            throw new ApiError("response", "Unexpected response format.", status);
        }
    }
    if (!response.ok) throw httpError(response, data);
    return data;
}

export function createApiClient({
    getConfig = getApiConfig,
    fetchImpl = globalThis.fetch,
    getSession = () => null,
    onUnauthorized,
} = {}) {
    // Each immutable session object represents one login, even if a token is reused.
    const notified = new WeakSet();

    function notify(session) {
        if (!onUnauthorized || notified.has(session)) return;
        try {
            if (getSession() !== session) return;
            notified.add(session);
            Promise.resolve(onUnauthorized(session)).catch(() => {});
        } catch {
            // An observer failure must not replace the original HTTP error.
        }
    }

    return async function request(path, options = {}) {
        const { method = "GET", auth = "public", query, body, signal, timeoutMs = 15000 } = options;
        if (!methods.includes(method) || !modes.includes(auth)
            || !Number.isInteger(timeoutMs) || timeoutMs < 0 || timeoutMs > 2147483647
            || (method === "GET" && body !== undefined)
            || (signal != null && !(signal instanceof AbortSignal))
            || Object.keys(options).some((key) =>
                !["method", "auth", "query", "body", "signal", "timeoutMs"].includes(key))) {
            throw new ApiError("request", "Invalid request options.");
        }
        if (signal?.aborted) throw new ApiError("cancelled", "Request cancelled.");
        const url = requestUrl(getConfig, path, query);
        const headers = new Headers({ Accept: "application/json" });
        const payload = body === undefined ? undefined : jsonBody(body);
        if (payload !== undefined) headers.set("Content-Type", "application/json");

        let session;
        if (auth !== "public") {
            try {
                session = getSession();
            } catch {
                throw new ApiError("auth", "Session unavailable.");
            }
            if (session != null) {
                const token = session.token;
                if (typeof token !== "string" || !/^[A-Za-z0-9._~-]+$/.test(token)) {
                    throw new ApiError("auth", "Invalid session credentials.");
                }
                headers.set("Authorization", "Bearer " + token);
            } else if (auth === "required") {
                throw new ApiError("auth", "Sign in to continue.");
            }
        }

        const controller = new AbortController();
        const cancel = () => controller.abort("cancelled");
        signal?.addEventListener("abort", cancel, { once: true });
        const timer = timeoutMs ? setTimeout(() => controller.abort("timeout"), timeoutMs) : null;
        try {
            const response = await fetchImpl(url, {
                method, headers, body: payload, signal: controller.signal,
                credentials: "omit", redirect: "manual", cache: "no-store",
            });
            const result = await parseResponse(response);
            controller.signal.throwIfAborted();
            return result;
        } catch (error) {
            if (controller.signal.reason === "timeout") {
                throw new ApiError("timeout", "Request timed out.");
            }
            if (controller.signal.aborted || error?.name === "AbortError") {
                throw new ApiError("cancelled", "Request cancelled.");
            }
            if (error instanceof ApiError) {
                const invalid = error.status === 401 || error.code === "ACCOUNT_DEACTIVATED";
                if (error.kind === "http" && invalid && session
                    && path.toLowerCase() !== endpoints.auth.login) notify(session);
                throw error;
            }
            if (globalThis.navigator?.onLine === false) {
                throw new ApiError("offline", "You appear to be offline.");
            }
            throw new ApiError("network", "Unable to reach the API.");
        } finally {
            clearTimeout(timer);
            signal?.removeEventListener("abort", cancel);
        }
    };
}

export const request = createApiClient();
