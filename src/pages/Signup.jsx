import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { CircleCheck, Play } from "lucide-react";
import { signup } from "../api/authService";
import { useAuth } from "../hooks/useAuth";
import { signupError, validateSignup } from "../utils/signup";
import AuthField from "../components/AuthField";
import { safeReturnTo } from "../utils/authRoutes";
import "./Signup.css";

const fields = [
    ["name", "Full name", "name"],
    ["email", "Email address", "email"],
    ["password", "Password", "new-password"],
    ["confirmPassword", "Confirm password", "new-password"],
];

export default function Signup() {
    const { request } = useAuth();
    const returnTo = safeReturnTo(useLocation().state?.returnTo);
    const pending = useRef(null);
    const [errors, setErrors] = useState({});
    const [notice, setNotice] = useState("");
    const [busy, setBusy] = useState(false);
    const [complete, setComplete] = useState(false);

    useEffect(() => () => pending.current?.abort(), []);

    async function submit(event) {
        event.preventDefault();
        if (pending.current || complete) return;
        const form = event.currentTarget;
        const values = Object.fromEntries(new FormData(form));
        const issues = validateSignup(values);
        setErrors(issues);
        setNotice("");
        const first = Object.keys(issues)[0];
        if (first) {
            form.elements.namedItem(first).focus();
            return;
        }

        const controller = new AbortController();
        pending.current = controller;
        setBusy(true);
        try {
            await signup(request, values, controller.signal);
            if (controller.signal.aborted) return;
            form.reset();
            setComplete(true);
        } catch (error) {
            if (!controller.signal.aborted) setNotice(signupError(error));
        } finally {
            pending.current = null;
            if (!controller.signal.aborted) setBusy(false);
        }
    }

    return (
        <main className="page-content signup-page">
            <section className="signup-card" aria-labelledby="signup-title">
                <div className="signup-brand"><Play size={16} fill="currentColor" /> VidTube</div>
                {complete ? (
                    <div role="status">
                        <h1 id="signup-title"><CircleCheck size={24} /> Account created</h1>
                        <p>Your registration is complete. You can continue browsing VidTube.</p>
                        <Link className="signup-action" to="/login" state={{ returnTo }}>Sign in</Link>
                        <Link className="signup-guest" to="/">Continue browsing</Link>
                    </div>
                ) : (
                    <form onSubmit={submit} noValidate>
                        <h1 id="signup-title">Create your account</h1>
                        <fieldset disabled={busy}>
                            {fields.map((field) => (
                                <AuthField prefix="signup" key={field[0]} field={field} error={errors[field[0]]} />
                            ))}
                        </fieldset>
                        <div role="alert" className="signup-error">
                            {notice || (Object.keys(errors).length > 0 && "Check the highlighted fields.")}
                        </div>
                        <button className="signup-action" type="submit" disabled={busy}>
                            <span aria-live="polite">{busy ? "Creating account…" : "Create account"}</span>
                        </button>
                        <Link className="signup-guest" to="/login" state={{ returnTo }}>Already have an account? Sign in</Link>
                        <Link className="signup-guest" to="/">
                            Continue as guest
                        </Link>
                    </form>
                )}
            </section>
        </main>
    );
}
