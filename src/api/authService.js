import { endpoints } from "../config/api.js";
import { ApiError } from "./ApiError.js";
import { validateChange } from "../utils/accountSecurity.js";

function invalidResponse() {
    return new ApiError("response", "Invalid account response.");
}

function checkChange(kind, current, values) {
    const errors = validateChange(kind, values, current.email);
    if (Object.keys(errors).length) throw new ApiError("validation", "Invalid account details.");
}

export async function changeEmail(request, current, values) {
    checkChange("email", current, values);
    const email = values.email.trim().toLowerCase();
    const data = await request(endpoints.auth.profile, {
        method: "PUT", auth: "required", body: { email, currentPassword: values.currentPassword },
    });
    const user = readUser(data);
    if (user.id !== current.id || user.email !== email || data.requiresLogin !== true ||
        data.message !== "Email updated. Sign in again." || "token" in data) throw invalidResponse();
}

export async function changePassword(request, current, values) {
    checkChange("password", current, values);
    const { currentPassword, newPassword } = values;
    const data = await request(endpoints.auth.changePassword, {
        method: "PUT", auth: "required", body: { currentPassword, newPassword },
    });
    if (data?.success !== true || data.message !== "Password changed successfully" ||
        "token" in data || "requiresLogin" in data) throw invalidResponse();
}

function readUser(data) {
    const user = data?.user;
    if (data?.success !== true || !user || typeof user.id !== "string"
        || !/^[a-f0-9]{24}$/i.test(user.id)
        || typeof user.name !== "string" || !user.name.trim()
        || typeof user.email !== "string" || !/^[^\s@]+@[^\s@]+$/.test(user.email)
        || typeof user.avatar !== "string" || !["user", "admin"].includes(user.role)
        || (user.isActive !== undefined && user.isActive !== true)) {
        throw invalidResponse();
    }
    // Only expose display fields. Server authorization remains authoritative.
    const { id, name, email, avatar, role } = user;
    return Object.freeze({ id, name, email, avatar, role });
}

export function readSession(data) {
    const token = data?.token;
    if (typeof token !== "string" || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) {
        throw invalidResponse();
    }
    return { user: readUser(data), session: Object.freeze({ token }) };
}

export async function getCurrentUser(request, expectedId, signal) {
    const data = await request(endpoints.auth.me, { auth: "required", signal });
    const user = readUser(data);
    if (user.id !== expectedId || data.user.isActive !== true) throw invalidResponse();
    return user;
}

export function profileChanges(user, draft) {
    const name = draft.name.trim();
    const avatar = draft.avatar.trim();
    if (name.length < 2 || name.length > 50) {
        throw new ApiError("validation", "Name must contain 2 to 50 characters.");
    }
    if (avatar) {
        const url = URL.canParse(avatar) && new URL(avatar);
        if (avatar.length > 2048 || !/^https:\/\//i.test(avatar) || !url ||
            url.username || url.password || /[\s\\]/.test(avatar)) {
            throw new ApiError("validation", "Use an HTTPS avatar URL without credentials, up to 2048 characters.");
        }
    }
    const body = {};
    if (name !== user.name) body.name = name;
    if (avatar !== user.avatar) body.avatar = avatar;
    return body;
}

export async function saveProfile(request, current, draft) {
    const body = profileChanges(current, draft);
    if (!Object.keys(body).length) return current;
    const data = await request(endpoints.auth.profile, { method: "PUT", auth: "required", body });
    const user = readUser(data);
    if (user.id !== current.id || user.email !== current.email || data.requiresLogin || "token" in data ||
        Object.entries(body).some(([key, value]) => user[key] !== value)) throw invalidResponse();
    return user;
}

export async function signup(request, { name, email, password }, signal) {
    const body = { name: name.trim(), email: email.trim().toLowerCase(), password };
    const data = await request(endpoints.auth.signup, {
        method: "POST", auth: "public", body, signal,
    });
    const user = readUser(data);
    if (user.role !== "user" || user.email !== body.email || user.name !== body.name
        || typeof data.message !== "string" || !data.message.trim()
        || typeof data.user.createdAt !== "string" || !Number.isFinite(Date.parse(data.user.createdAt))
        || "token" in data) throw invalidResponse();
    return user;
}

export function login({ request, establishSession }, { email, password }, signal) {
    const body = { email: email.trim().toLowerCase(), password };
    return establishSession(async (attemptSignal) => {
        const combined = signal ? AbortSignal.any([signal, attemptSignal]) : attemptSignal;
        const data = await request(endpoints.auth.login, {
            method: "POST", auth: "public", body, signal: combined,
        });
        if (combined.aborted) throw new ApiError("cancelled", "Sign-in cancelled.");
        if (data?.user?.email !== body.email) throw invalidResponse();
        return data;
    });
}
