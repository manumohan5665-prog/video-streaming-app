// Only destinations that can actually send a guest to login belong here.
// Profile consumes no query parameters. Never copy arbitrary URL data.
export function safeReturnTo(value) {
    return value === "/profile" || value === "/profile#account" ? value : "/";
}

export function loginDestination(location, browserPath) {
    if (browserPath !== location.pathname) return null;
    const path = location.pathname.toLowerCase().replace(/\/+$/, "");
    return safeReturnTo(path + (location.hash === "#account" ? location.hash : ""));
}

export function reauthenticationTarget(changed, pathname) {
    return (changed === "email" || changed === "password") && pathname !== "/login" ? "/login" : null;
}

export function routeDecision(access, { isAuthenticated, isLoading }) {
    if (access === "public") return "allow";
    if (access === "guest") {
        // Keep the submitting login form mounted until its attempt settles.
        return isAuthenticated ? "redirect" : "allow";
    }
    if (isAuthenticated) return "allow";
    return isLoading ? "wait" : "login";
}
