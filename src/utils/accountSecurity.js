const tooLong = value => new TextEncoder().encode(value).length > 72;
const limit = "Use at most 72 UTF-8 bytes. Some characters use multiple bytes.";

export function validateChange(kind, values, currentEmail) {
    const { currentPassword = "", newPassword = "", confirmPassword = "", email = "" } = values;
    const errors = {};
    if (kind === "email") {
        const address = email.trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) errors.email = "Enter a valid email address.";
        else if (address === currentEmail.trim().toLowerCase()) errors.email = "Enter a different email address.";
    }
    if (!currentPassword.trim()) errors.currentPassword = "Enter your current password.";
    else if (tooLong(currentPassword)) errors.currentPassword = limit;
    if (kind === "password") {
        if (!newPassword.trim() || newPassword.length < 8) errors.newPassword = "Use at least 8 characters.";
        else if (tooLong(newPassword)) errors.newPassword = limit;
        else if (newPassword === currentPassword) errors.newPassword = "Choose a different password.";
        if (!confirmPassword || confirmPassword !== newPassword) errors.confirmPassword = "Repeat the new password exactly.";
    }
    return errors;
}

export function changeError(error) {
    if (error.status === 400 && error.message === "Current password is incorrect") {
        return { currentPassword: "Current password is incorrect." };
    }
    if (error.status === 409 && error.message === "Email already registered") {
        return { email: "This email is already registered." };
    }
    if (error.status === 429) {
        const seconds = error.rate?.retryAfter;
        return { form: seconds > 0 ? "Too many attempts. Try again in " + seconds + " seconds."
            : "Too many attempts. Try again later." };
    }
    if (error.status === 409) return { form: "Your account changed. Refresh your profile before trying again." };
    if (error.status === 403) return { form: "This change is not permitted." };
    if (error.status >= 400 && error.status < 500) return { form: "Change rejected. Check the details and try again." };
    if (error.kind === "busy") return { form: "Another account operation is in progress." };
    const reason = { timeout: "Request timed out. ", cancelled: "Request cancelled. ",
        offline: "You appear to be offline. ", network: "Connection lost. " }[error.kind] || "";
    return { form: reason + "We couldn't confirm the change. It may have taken effect. Refresh your profile before retrying." };
}
