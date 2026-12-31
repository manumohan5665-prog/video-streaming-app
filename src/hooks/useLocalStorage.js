import { useEffect, useRef, useState } from "react";
import { readGuestCollection, saveGuestChanges } from "../utils/guestVideos";

export default function useLocalStorage(key) {
    const [value, setValue] = useState(() => readGuestCollection(key));
    const previous = useRef(value);

    // Only write committed changes, never mount-time fallbacks or updater functions.
    useEffect(() => {
        if (previous.current !== value) {
            saveGuestChanges(key, previous.current, value);
            previous.current = value;
        }
    }, [key, value]);

    return [value, setValue];
}
