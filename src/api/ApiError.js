const statuses = {
    400: ["INVALID_REQUEST", "Invalid request."],
    401: ["UNAUTHORIZED", "Sign in again to continue."],
    403: ["FORBIDDEN", "Access forbidden."],
    404: ["NOT_FOUND", "Resource unavailable."],
    409: ["CONFLICT", "The request conflicts with the current data."],
    413: ["PAYLOAD_TOO_LARGE", "The request is too large."],
    415: ["UNSUPPORTED_MEDIA_TYPE", "Unsupported content type."],
    429: ["RATE_LIMITED", "Too many requests. Try again later."],
    500: ["SERVER_ERROR", "Internal server error."],
    502: ["BAD_GATEWAY", "Bad gateway."],
    503: ["SERVICE_UNAVAILABLE", "Service unavailable."],
    504: ["GATEWAY_TIMEOUT", "Gateway timeout."],
};

// Only display reviewed backend text. Never copy arbitrary error payloads.
const validationMessages = new Set([
    "Name, email and password are required",
    "Email and password are required",
    "Invalid email",
    "Invalid email or password",
    "Email already registered",
    "Password must be at least 8 characters",
    "Password cannot exceed 72 bytes",
    "Name must contain 2 to 50 characters",
    "Invalid avatar URL",
    "Avatar must be a valid HTTPS URL",
    "Valid current password required",
    "Current password is incorrect",
]);

export class ApiError extends Error {
    constructor(kind, message, status = null, code = kind) {
        super(message);
        this.name = "ApiError";
        this.kind = kind;
        this.status = status;
        this.code = code;
    }
}

function seconds(value) {
    return /^\d+$/.test(value) && Number.isSafeInteger(Number(value)) ? Number(value) : null;
}

function rateInfo(headers) {
    const retry = headers.get("Retry-After");
    let retryAfter = seconds(retry);
    if (retryAfter === null && retry?.endsWith(" GMT")) {
        const date = Date.parse(retry);
        if (Number.isFinite(date)) retryAfter = Math.max(0, Math.ceil((date - Date.now()) / 1000));
    }

    const fields = new Map();
    for (const part of (headers.get("RateLimit") ?? "").split(",")) {
        const match = /^(limit|remaining|reset)\s*=\s*(\d+)$/i.exec(part.trim());
        if (match) fields.set(match[1].toLowerCase(), match[2]);
    }
    const read = (name) => seconds(fields.get(name) ?? headers.get("RateLimit-" + name));
    return { retryAfter, limit: read("limit"), remaining: read("remaining"), reset: read("reset") };
}

export function httpError(response, data) {
    const { status, headers } = response;
    if (status === 403 && data?.success === false && data.message === "Your account has been deactivated") {
        return new ApiError("http", data.message, status, "ACCOUNT_DEACTIVATED");
    }
    const [code, fallback] = statuses[status] ?? ["HTTP_ERROR", "Request failed."];
    const safe = [400, 401, 409].includes(status) && validationMessages.has(data?.message);
    const error = new ApiError("http", safe ? data.message : fallback, status, code);
    if (status === 429 || headers.has("Retry-After")) error.rate = rateInfo(headers);
    return error;
}
