import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Navigate, Outlet, useLocation, useNavigate } from "react-router-dom";
import { getAuthSession } from "../../api/auth";

export function ProtectedRoute() {
  const location = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    const onSessionExpired = () =>
      navigate("/login", { replace: true, state: { from: location.pathname } });
    window.addEventListener("auth-session-expired", onSessionExpired);
    return () =>
      window.removeEventListener("auth-session-expired", onSessionExpired);
  }, [location.pathname, navigate]);
  const session = useQuery({
    queryKey: ["auth", "session"],
    queryFn: getAuthSession,
    retry: false,
  });
  if (session.isPending)
    return (
      <main className="flex min-h-screen flex-col items-center justify-center px-4 py-7">
        <p className="text-sm text-sage-500">Проверяем сессию…</p>
      </main>
    );
  if (session.isError)
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <Outlet />;
}
