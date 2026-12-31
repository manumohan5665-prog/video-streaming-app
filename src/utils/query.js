// Query arguments are scalar resource IDs or flat, normalized API filters.
export function queryKey(params) {
    if (typeof params === "string") return JSON.stringify(params);
    if (!params || Object.getPrototypeOf(params) !== Object.prototype) throw new TypeError("Invalid query");
    const entries = Object.entries(params).filter(([, value]) => value !== undefined);
    if (entries.some(([, value]) => typeof value !== "string" && !Number.isFinite(value) && typeof value !== "boolean")) {
        throw new TypeError("Invalid query value");
    }
    return JSON.stringify(Object.fromEntries(entries.sort(([a], [b]) => a.localeCompare(b))));
}

// Each effect owns its controller. Ignore late results even if the transport
// continues after abort. Only use this for reads, never for view increments.
function startQuery(load, publish, scope) {
    const controller = new AbortController();
    const signal = scope ? AbortSignal.any([scope, controller.signal]) : controller.signal;
    async function run() {
        if (signal.aborted) return;
        try {
            const data = await load(signal);
            if (!signal.aborted) publish({ status: "success", data, error: null });
        } catch (error) {
            if (!signal.aborted) publish({ status: "error", data: null, error });
        }
    }
    // A StrictMode setup immediately followed by cleanup need not send a request.
    queueMicrotask(run);
    return () => controller.abort();
}

const idle = { status: "idle", data: null, error: null };
const loading = { ...idle, status: "loading" };

export function createRead(load, request, key, scope, access) {
    if (!["public", "optional", "required"].includes(access)) throw new TypeError("Invalid query access");
    let snapshot = key === null ? idle : loading;
    let retry;
    return {
        getSnapshot: () => snapshot,
        retry: () => retry?.(),
        subscribe(notify) {
            if (key === null) return () => {};
            const run = () => startQuery(signal => {
                const read = (path, options = {}) => {
                    if ((options.method ?? "GET") !== "GET" || (options.auth ?? access) !== access) {
                        throw new TypeError("Query access or method mismatch");
                    }
                    const combined = options.signal && options.signal !== signal
                        ? AbortSignal.any([signal, options.signal]) : signal;
                    return request(path, { ...options, auth: access, signal: combined });
                };
                return load(read, JSON.parse(key), signal);
            }, value => {
                snapshot = value;
                notify();
            }, scope);
            let cancel = run();
            retry = () => {
                if (snapshot === loading || scope?.aborted) return;
                cancel();
                snapshot = loading;
                notify();
                cancel = run();
            };
            return () => {
                cancel();
                retry = undefined;
                snapshot = loading;
            };
        },
    };
}
