import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { UserRound } from "lucide-react";
import { useAuth } from "../hooks/useAuth";
import AccountSecurity from "../components/AccountSecurity";
import "./Signup.css";
import "./Profile.css";

export default function Profile() {
    const { user } = useAuth();
    return user && <Account key={user.id} user={user} />;
}

function Account({ user }) {
    const { refreshUser, updateProfile, isLoading, changing } = useAuth();
    const [draft, setDraft] = useState(null);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");
    const [revision, setRevision] = useState(0);

    useEffect(() => {
        let current = true;
        refreshUser().catch(() => {
            if (current) setError("Could not refresh your profile. Showing the last known details.");
        });
        return () => { current = false; };
    }, [refreshUser, revision]);

    function reset() {
        setDraft(null);
        setError("");
        setNotice("");
    }

    async function submit(event) {
        event.preventDefault();
        if (isLoading) return;
        setError("");
        try {
            await updateProfile(draft);
            setDraft(null);
            setNotice("Profile saved.");
        } catch (failure) {
            if (failure.kind === "validation" || failure.status === 429) setError(failure.message);
            else if (failure.status === 409) setError("Your account changed. Cancel and refresh before editing again.");
            else setError("Could not confirm the update. Cancel and refresh to check your profile.");
        }
    }

    const unchanged = draft && draft.name.trim() === user.name && draft.avatar.trim() === user.avatar;
    return (
        <main className="page-content">
            <section className="profile-card signup-card" id="account" aria-labelledby="profile-title">
                <h1 id="profile-title"><UserRound aria-hidden="true" /> My profile</h1>
                <dl>
                    <dt>Full name</dt>
                    <dd>{user.name}</dd>
                    <dt>Email address</dt>
                    <dd>{user.email}</dd>
                    <dt>Avatar URL</dt>
                    <dd>{user.avatar || "No avatar set"}</dd>
                </dl>
                <p role="status">{!changing && (isLoading ? (draft ? "Saving..." : "Refreshing...") : notice)}</p>
                <p className="signup-error" role="alert">{error}</p>
                {draft ? (
                    <form onSubmit={submit} onChange={() => setError("")}>
                        <fieldset disabled={isLoading}>
                            <div className="signup-field">
                                <label htmlFor="profile-name">Full name</label>
                                <div className="signup-input">
                                    <input id="profile-name" autoComplete="name" required value={draft.name}
                                        onChange={e => setDraft({ ...draft, name: e.target.value })} />
                                </div>
                            </div>
                            <div className="signup-field">
                                <label htmlFor="profile-avatar">Avatar URL (optional)</label>
                                <div className="signup-input">
                                    <input id="profile-avatar" type="url" value={draft.avatar}
                                        aria-describedby="avatar-help"
                                        onChange={e => setDraft({ ...draft, avatar: e.target.value })} />
                                </div>
                                <p id="avatar-help">Use a public HTTPS URL. Clear this field to remove your avatar.</p>
                            </div>
                            <button className="signup-action" disabled={unchanged}>Save changes</button>
                            <button type="button" className="profile-secondary" onClick={reset}>Cancel</button>
                        </fieldset>
                    </form>
                ) : (
                    <>
                        <button className="signup-action" disabled={isLoading} onClick={() => {
                            reset();
                            setDraft({ name: user.name, avatar: user.avatar });
                        }}>Edit profile</button>
                        <button className="profile-secondary" disabled={isLoading} onClick={() => {
                            reset();
                            setRevision(value => value + 1);
                        }}>Refresh profile</button>
                    </>
                )}
                {!draft && <AccountSecurity />}
                <Link to="/">Continue browsing</Link>
            </section>
        </main>
    );
}
