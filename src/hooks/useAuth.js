import { useContext } from "react";
import { AuthContext } from "../context/AuthContext.js";

export function useAuth() {
    const value = useContext(AuthContext);
    if (!value) throw new Error("useAuth requires AuthProvider.");
    return value;
}
