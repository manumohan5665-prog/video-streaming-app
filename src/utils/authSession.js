import { createApiClient } from "../api/client.js";
import { ApiError } from "../api/ApiError.js";
import { changeEmail, changePassword, getCurrentUser, readSession, saveProfile } from "../api/authService.js";

const guest = Object.freeze({ status: "guest", user: null });
const cancelled = () => new ApiError("cancelled", "Session operation cancelled.");

export function createAuthSession({ fetchImpl, getConfig } = {}) {
    const listeners = new Set();
    let state = guest;
    let session = null;
    let lifetime = new AbortController();
    let attempt = null;
    let refresh = null;
    let mutation = null;
    let active = true;

    function publish(user = state.user, changed = null) {
        const status = attempt || refresh || mutation ? "loading" : session ? "authenticated" : "guest";
        state = changed ? Object.freeze({ ...guest, changed })
            : status === "guest" ? guest : Object.freeze({ status, user, ...(mutation && { changing: mutation }) });
        for (const listener of listeners) listener();
    }

    function replace(next = null, changed = null) {
        const previous = lifetime;
        const pending = attempt;
        session = next?.session ?? null;
        lifetime = new AbortController();
        attempt = null;
        refresh = null;
        mutation = null;
        previous.abort();
        pending?.controller.abort();
        publish(next?.user ?? null, changed);
    }

    const send = createApiClient({
        fetchImpl, getConfig,
        getSession: () => session,
        onUnauthorized: (snapshot) => {
            if (snapshot === session) replace();
        },
    });

    function request(path, options = {}) {
        if (!active) return Promise.reject(cancelled());
        if (!options.auth || options.auth === "public") return send(path, options);
        const signal = options.signal
            ? AbortSignal.any([lifetime.signal, options.signal])
            : lifetime.signal;
        return send(path, { ...options, signal });
    }

    // Register work before starting it. A superseded promise cannot commit or
    // clear its replacement, even when its transport ignores cancellation.
    function establishSession(load) {
        if (!active) return Promise.reject(cancelled());
        if (attempt && attempt.load === load) return attempt.promise;
        attempt?.controller.abort();
        const controller = new AbortController();
        const job = { controller, load };
        attempt = job;
        job.promise = Promise.resolve().then(async () => {
            if (job !== attempt) throw cancelled();
            const data = await load(controller.signal);
            if (job !== attempt) throw cancelled();
            const next = readSession(data);
            attempt = null;
            replace(next);
            return next.user;
        }).catch((error) => {
            if (job !== attempt) throw cancelled();
            attempt = null;
            publish();
            if (error instanceof ApiError) throw error;
            throw new ApiError("auth", "Unable to establish session.");
        });
        publish();
        return job.promise;
    }

    // Serialize profile reads and writes so an older read cannot undo a save.
    function profileOperation(load, writing = false) {
        if (mutation) return Promise.reject(new ApiError("busy", "Account busy."));
        if (!active) return Promise.reject(cancelled());
        if (!session) return Promise.reject(new ApiError("auth", "Sign in to continue."));
        if (refresh) return writing ? Promise.reject(new ApiError("busy", "Profile busy.")) : refresh;
        const snapshot = session;
        refresh = load(state.user).then((user) => {
            if (snapshot !== session) throw cancelled();
            refresh = null;
            publish(user);
            return user;
        }, (error) => {
            if (snapshot === session) {
                refresh = null;
                publish();
            }
            throw error;
        });
        publish();
        return refresh;
    }

    async function changeCredentials(kind, values) {
        if (!active || !session) throw new ApiError("auth", "Sign in to continue.");
        if (mutation || refresh || attempt) throw new ApiError("busy", "Account busy.");
        const snapshot = session;
        mutation = kind;
        publish();
        try {
            const change = kind === "email" ? changeEmail : changePassword;
            await change(request, state.user, values);
            if (snapshot !== session) throw cancelled();
            replace(null, kind);
        } catch (error) {
            if (snapshot === session) {
                mutation = null;
                publish();
            }
            throw error;
        }
    }

    return {
        getSnapshot: () => state,
        getSessionSignal: () => lifetime.signal,
        subscribe(listener) {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
        mount() {
            active = true;
            return () => {
                active = false;
                replace();
            };
        },
        actions: Object.freeze({
            request, establishSession,
            changeEmail: values => changeCredentials("email", values),
            changePassword: values => changeCredentials("password", values),
            acknowledgeChange() {
                if (state.changed) publish();
            },
            refreshUser(signal) {
                return profileOperation(user => getCurrentUser(request, user.id, signal));
            },
            updateProfile(draft) {
                return profileOperation(user => saveProfile(request, user, draft), true);
            },
            logout() {
                if (session || attempt) replace();
            },
        }),
    };
}
