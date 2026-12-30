import { useEffect } from "react";
import { Navigate, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { loginDestination, routeDecision, safeReturnTo } from "../utils/authRoutes";

export default function ProtectedRoute({ guestOnly = false, fallback = null }) {
    const auth = useAuth();
    const location = useLocation();
    const navigate = useNavigate();
    const decision = routeDecision(guestOnly ? "guest" : "account", auth);

    useEffect(() => {
        // Logout can replace browser history before BrowserRouter commits home.
        if (decision !== "login") return;
        const returnTo = loginDestination(location, window.location.pathname);
        if (!returnTo) return;
        navigate("/login", { replace: true, state: { returnTo } });
    }, [decision, location, navigate]);

    if (decision === "wait") return fallback;
    if (decision === "login") return null;
    if (decision === "redirect") {
        return <Navigate to={safeReturnTo(location.state?.returnTo)} replace />;
    }
    return <Outlet />;
}
