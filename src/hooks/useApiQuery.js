import { useMemo, useSyncExternalStore } from "react";
import { useAuth } from "./useAuth";
import { createRead, queryKey } from "../utils/query";

// Supply a stable service function (request, params, signal). Use null to
// disable a read. Only explicitly public results survive session changes.
export default function useApiQuery(load, params = {}, access = "required") {
    const { request, sessionSignal, isAuthenticated } = useAuth();
    const enabled = params !== null && (access === "public" || access === "optional" || isAuthenticated);
    const scope = access === "public" ? null : sessionSignal;
    const key = enabled ? queryKey(params) : null;
    const query = useMemo(() => createRead(load, request, key, scope, access), [load, request, key, scope, access]);
    const result = useSyncExternalStore(query.subscribe, query.getSnapshot);
    return { ...result, retry: query.retry };
}
