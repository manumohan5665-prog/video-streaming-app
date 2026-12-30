import { useRef, useState } from "react";
import { useAuth } from "../hooks/useAuth";
import { changeError, validateChange } from "../utils/accountSecurity";
import AuthField from "./AuthField";

const current = ["currentPassword", "Current password", "current-password"];
const fields = {
    email: [["email", "New email address", "email"], current],
    password: [
        current,
        ["newPassword", "New password", "new-password"],
        ["confirmPassword", "Confirm new password", "new-password"],
    ],
};

function SecurityForm({ kind }) {
    const { user, isLoading, changeEmail, changePassword } = useAuth();
    const pending = useRef(false);
    const [errors, setErrors] = useState({});
    const [saving, setSaving] = useState(false);
    const email = kind === "email";
    const title = email ? "Change email address" : "Change password";

    async function submit(event) {
        event.preventDefault();
        if (pending.current || isLoading) return;
        const form = event.currentTarget;
        const values = Object.fromEntries(new FormData(form));
        const issues = validateChange(kind, values, user.email);
        setErrors(issues);
        const first = Object.keys(issues)[0];
        if (first) {
            form.elements.namedItem(first).focus();
            return;
        }
        pending.current = true;
        setSaving(true);
        try {
            await (email ? changeEmail : changePassword)(values);
            form.reset();
        } catch (error) {
            if (form.isConnected) setErrors(changeError(error));
        } finally {
            pending.current = false;
            setSaving(false);
        }
    }

    return (
        <form className="account-security" onSubmit={submit} noValidate aria-labelledby={kind + "-title"}>
            <h2 id={kind + "-title"}>{title}</h2>
            <p>{email ? "Current email: " + user.email : "Use a different password with at least 8 characters and at most 72 UTF-8 bytes."}</p>
            <fieldset disabled={isLoading || saving}>
                {fields[kind].map(field => (
                    <AuthField key={field[0]} prefix={kind} field={field} error={errors[field[0]]} />
                ))}
                <p>After this change, you will need to sign in again.</p>
                <button className="signup-action" type="submit">{title}</button>
            </fieldset>
            <p role="status">{saving && "Submitting change..."}</p>
            <p role="alert" className="signup-error">
                {errors.form || (Object.keys(errors).length > 0 && "Check the highlighted fields.")}
            </p>
        </form>
    );
}

export default function AccountSecurity() {
    return (
        <>
            <SecurityForm kind="email" />
            <SecurityForm kind="password" />
        </>
    );
}
