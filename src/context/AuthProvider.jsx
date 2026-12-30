import { useLayoutEffect, useMemo, useState, useSyncExternalStore } from "react";
import { createAuthSession } from "../utils/authSession.js";
import { AuthContext } from "./AuthContext.js";

export default function AuthProvider({ children }) {
    const [store] = useState(createAuthSession);
    useLayoutEffect(() => store.mount(), [store]);
    const state = useSyncExternalStore(store.subscribe, store.getSnapshot);
    const value = useMemo(() => ({
        ...state,
        ...store.actions,
        isLoading: state.status === "loading",
        isAuthenticated: state.user !== null,
    }), [store, state]);

    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
