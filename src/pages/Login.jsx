import { useLayoutEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Play } from "lucide-react";
import AuthField from "../components/AuthField";
import { useAuth } from "../hooks/useAuth";
import { login } from "../api/authService";
import { loginError, validateLogin } from "../utils/login";
import { safeReturnTo } from "../utils/authRoutes";
import "./Signup.css";

export default function Login() {
    const auth = useAuth();
    const [changed] = useState(auth.changed);
    const { acknowledgeChange } = auth;
    useLayoutEffect(() => { acknowledgeChange(); }, [acknowledgeChange]);
    const returnTo = safeReturnTo(useLocation().state?.returnTo);
    const pending = useRef(null);
    const [errors, setErrors] = useState({});
    const [notice, setNotice] = useState("");
    useLayoutEffect(() => () => pending.current?.abort(), []);

    async function submit(event) {
        event.preventDefault();
        if (pending.current || auth.isLoading || auth.isAuthenticated) return;
        const form = event.currentTarget;
        const values = Object.fromEntries(new FormData(form));
        const issues = validateLogin(values);
        setNotice("");
        setErrors(issues);
        const first = Object.keys(issues)[0];
        if (first) {
            form.elements.namedItem(first).focus();
            return;
        }
        const controller = new AbortController();
        pending.current = controller;
        try {
            await login(auth, values, controller.signal);
            if (!controller.signal.aborted) {
                form.reset();
            }
        } catch (error) {
            if (!controller.signal.aborted) setNotice(loginError(error));
        } finally {
            pending.current = null;
        }
    }

    return (
        <main className="page-content">
            <section className="signup-card" aria-labelledby="login-title">
                <div className="signup-brand"><Play size={16} fill="currentColor" /> VidTube</div>
                <form onSubmit={submit} noValidate>
                    <h1 id="login-title">Sign in to VidTube</h1>
                    {changed && <p role="status">{changed === "email"
                        ? "Email updated. Sign in with your new email address."
                        : "Password changed. Sign in with your new password."}</p>}
                    <fieldset disabled={auth.isLoading}>
                        <AuthField prefix="login" field={["email", "Email address", "username"]} error={errors.email} />
                        <AuthField prefix="login" field={["password", "Password", "current-password"]} error={errors.password} />
                    </fieldset>
                    <div role="alert" className="signup-error">
                        {notice || (Object.keys(errors).length > 0 && "Check the highlighted fields.")}
                    </div>
                    <button className="signup-action" type="submit" disabled={auth.isLoading}>
                        <span aria-live="polite">{auth.isLoading ? "Signing in…" : "Sign in"}</span>
                    </button>
                    <Link className="signup-guest" to="/signup" state={{ returnTo }}>Create account</Link>
                    <Link className="signup-guest" to="/">Continue as guest</Link>
                </form>
            </section>
        </main>
    );
}
