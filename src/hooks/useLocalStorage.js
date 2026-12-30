import { useEffect, useRef, useState } from "react";
import { getStorage, setStorage } from "../utils/storage";

export default function useLocalStorage(key, initialValue) {
    const [value, setValue] = useState(() => getStorage(key, initialValue));
    const previous = useRef(value);

    // Only write committed changes, never mount-time fallbacks or updater functions.
    useEffect(() => {
        if (previous.current !== value) {
            setStorage(key, value);
            previous.current = value;
        }
    }, [key, value]);

    return [value, setValue];
}
