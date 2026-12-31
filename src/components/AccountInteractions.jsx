import { useMemo, useState } from "react";
import { Bookmark, Heart, ThumbsUp } from "lucide-react";
import { setInteraction, statusLoader } from "../api/interactionService";
import useApiQuery from "../hooks/useApiQuery";
import { useAuth } from "../hooks/useAuth";

const actions = [
    ["like", "Like", ThumbsUp],
    ["favorite", "Favourite", Heart],
    ["watchLater", "Watch later", Bookmark],
];

export default function AccountInteractions({ id }) {
    const { sessionSignal } = useAuth();
    const [reconciled, setReconciled] = useState(null);
    const load = useMemo(() => statusLoader(sessionSignal), [sessionSignal]);
    const result = useApiQuery(load, id, "required");
    if (result.status === "error") {
        const status = result.error.status;
        return (
            <div className="interaction-notice" role="alert">
                {status === 404 ? "Video unavailable." : status === 429
                    ? "Too many requests. Try again later." : "Could not load your actions."}
                <button type="button" onClick={result.retry}>Refresh status</button>
            </div>
        );
    }
    if (result.status !== "success") return <span role="status">Loading actions...</span>;
    // A new query first renders loading, dropping every prior private flag.
    return <Controls id={id} initial={result.data} reconciled={reconciled === sessionSignal}
        refresh={() => {
            setReconciled(sessionSignal);
            result.retry();
        }} />;
}

function Controls({ id, initial, refresh, reconciled }) {
    const { request, sessionSignal } = useAuth();
    const [flags, setFlags] = useState(initial);
    const [busy, setBusy] = useState({});
    const [message, setMessage] = useState(reconciled
        ? "Change unconfirmed. Showing the latest account status." : "");

    async function toggle(action) {
        if (busy[action] || sessionSignal.aborted) return;
        setBusy(current => ({ ...current, [action]: true }));
        setMessage("");
        try {
            const confirmed = await setInteraction(request, sessionSignal, id, action, !flags[action]);
            if (!sessionSignal.aborted) setFlags(current => ({ ...current, [action]: confirmed }));
        } catch (error) {
            if (sessionSignal.aborted) return;
            if (error.status === 429 || error.status === 403) {
                setMessage(error.status === 429 ? "Too many requests. Try again later." : "Action unavailable.");
            } else {
                // Reconcile conflicts and uncertain outcomes with a GET only.
                refresh();
            }
        } finally {
            if (!sessionSignal.aborted) setBusy(current => ({ ...current, [action]: false }));
        }
    }

    return (
        <>
            {actions.map(([action, label, Icon]) => (
                <button key={action} type="button" aria-label={label} aria-pressed={flags[action]}
                    aria-busy={!!busy[action]} disabled={busy[action]}
                    className={flags[action] ? "video-action-button active" : "video-action-button"}
                    onClick={() => toggle(action)}>
                    <Icon size={18} fill={flags[action] ? "currentColor" : "none"} strokeWidth={2} />
                </button>
            ))}
            {message && <span className="interaction-notice" role="alert">{message}</span>}
        </>
    );
}
