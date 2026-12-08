"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

// Completes a social sign-in: the identity service redirects here with the
// session payload in the URL fragment (so it never touches server logs).
export default function SSOPage() {
  const router = useRouter();

  useEffect(() => {
    const raw = window.location.hash.replace(/^#/, "");
    if (!raw) {
      router.replace("/?sso_error=state");
      return;
    }
    try {
      const bytes = Uint8Array.from(atob(raw.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
      const payload = JSON.parse(new TextDecoder().decode(bytes));
      if (!payload.user || typeof payload.user.id !== "string" || !payload.user.email) {
        throw new Error("invalid session payload");
      }
      localStorage.setItem("sap_user", JSON.stringify(payload.user));
      if (payload.csrf_token) sessionStorage.setItem("sap_csrf", payload.csrf_token);
      window.dispatchEvent(new Event("session-user-changed"));
      router.replace(payload.user.must_change_password ? "/security?password_change=required" : "/apps");
    } catch {
      router.replace("/?sso_error=state");
    }
  }, [router]);

  return (
    <main className="login-wrap">
      <section className="login-main">
        <div className="login-card">
          <div className="mark-lg"><img src="/logo.png" alt="SA logo" /></div>
          <h1>Signing you in…</h1>
          <div className="sub">Please wait while we complete your sign-in.</div>
        </div>
      </section>
    </main>
  );
}
