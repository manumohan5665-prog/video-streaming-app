import { useSyncExternalStore } from "react";
import { collectionChanges, listCollection } from "../api/collectionService";
import { useAuth } from "./useAuth";
import useApiQuery from "./useApiQuery";

export default function useCollection(kind, page, limit) {
    const { sessionSignal } = useAuth();
    const changes = collectionChanges(sessionSignal, kind);
    const version = useSyncExternalStore(changes.subscribe, changes.snapshot);
    return useApiQuery(listCollection, { kind, page, limit, version }, "required");
}
