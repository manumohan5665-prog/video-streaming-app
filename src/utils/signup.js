import { ApiError } from "../api/ApiError.js";

export function validateSignup({ name = "", email = "", password = "", confirmPassword = "" }) {
    const errors = {};
    const length = name.trim().length;
    if (!length) errors.name = "Enter your full name.";
    else if (length < 2 || length > 50) errors.name = "Use 2 to 50 characters.";
    if (!email.trim()) errors.email = "Enter your email address.";
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
        errors.email = "Enter an email address like name@example.com.";
    }
    if (!password.trim()) errors.password = "Enter a password.";
    else if (password.length < 8) errors.password = "Use at least 8 characters.";
    else if (new TextEncoder().encode(password).length > 72) {
        errors.password = "Use at most 72 UTF-8 bytes. Some characters use multiple bytes.";
    }
    if (!confirmPassword) errors.confirmPassword = "Repeat your password.";
    else if (password !== confirmPassword) errors.confirmPassword = "Passwords do not match.";
    return errors;
}

export function signupError(error) {
    const uncertain = "We couldn't confirm registration. The account may have been created.";
    if (!(error instanceof ApiError)) return uncertain;
    if (error.status === 400) return error.message;
    if (error.status === 409) return "This email is already registered.";
    if (error.status === 413) return "The registration details are too large.";
    if (error.status === 415) return "The server couldn't accept the registration format.";
    if (error.status === 429) {
        const seconds = error.rate?.retryAfter;
        return seconds > 0 ? "Too many attempts. Try again in " + seconds + " seconds."
            : "Too many registration attempts. Please try again later.";
    }
    if (error.kind === "configuration") return "Registration is not configured yet.";
    if (error.kind === "offline") return "You appear to be offline. Check your connection.";
    if (error.kind === "network") return "Connection lost. " + uncertain;
    if (error.kind === "timeout") return "The request timed out. " + uncertain;
    if (error.kind === "cancelled") return "Request cancelled. " + uncertain;
    if (error.status >= 500) return "The server encountered a problem. " + uncertain;
    return uncertain;
}
