import { ApiError } from "../api/ApiError.js";

export function validateLogin({ email = "", password = "" }) {
    const errors = {};
    if (!email.trim()) errors.email = "Enter your email address.";
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
        errors.email = "Enter an email address like name@example.com.";
    }
    if (!password.trim()) errors.password = "Enter your password.";
    else if (new TextEncoder().encode(password).length > 72) {
        errors.password = "Use at most 72 UTF-8 bytes.";
    }
    return errors;
}

export function loginError(error) {
    const fallback = "We couldn't sign you in. Please try again later.";
    if (!(error instanceof ApiError)) return fallback;
    if (error.status === 400) return "Check your email and password.";
    if (error.status === 401) return "Invalid email or password.";
    if (error.code === "ACCOUNT_DEACTIVATED") return "Your account has been deactivated.";
    if (error.status === 403) return "Sign-in is unavailable for this account.";
    if (error.status === 429) {
        const seconds = error.rate?.retryAfter;
        return seconds > 0 ? "Too many attempts. Try again in " + seconds + " seconds."
            : "Too many sign-in attempts. Please try again later.";
    }
    if (error.kind === "configuration") return "Sign-in is not configured yet.";
    if (error.kind === "network" || error.kind === "offline") return "Check your connection and try again.";
    if (error.kind === "timeout") return "Sign-in timed out. Please try again.";
    if (error.kind === "cancelled") return "Sign-in cancelled.";
    return fallback;
}
