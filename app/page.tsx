"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { login, verifyMFA, forgotPassword, resetPassword } from "@/lib/api";

const FEATURES = [
  { title: "Sales that fit your process", desc: "Configurable pipelines, products, quotations and approval workflows.", icon: "M4 20V10M10 20V4M16 20v-7M21 20H3" },
  { title: "People, time and field work", desc: "Attendance, leave, timesheets, payroll and location-aware visits.", icon: "M12 21s-7-5.1-7-11a7 7 0 0 1 14 0c0 5.9-7 11-7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z" },
  { title: "One company, one portal", desc: "Goals, targets, approvals, travel and expenses in a single secure workplace.", icon: "M12 3l8 3v6c0 4.5-3.2 7.7-8 9-4.8-1.3-8-4.5-8-9V6z" },
];

const SSO_ERROR_MESSAGES: Record<string, string> = {
  not_configured: "That sign-in provider is not configured yet. Use your email and password.",
  denied: "Sign-in was cancelled at the provider.",
  state: "The sign-in session expired. Please try again.",
  upstream: "The sign-in provider could not be reached. Try again in a moment.",
  no_email: "The provider did not share an email address, so your account cannot be matched.",
  account_not_found: "No active SA Portal account matches that identity. Contact your administrator.",
};

type Mode = "login" | "forgot" | "reset";

function LoginInner() {
  const router = useRouter();
  const params = useSearchParams();
  const ssoError = params.get("sso_error");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [challenge, setChallenge] = useState("");
  const [code, setCode] = useState("");
  const [mode, setMode] = useState<Mode>("login");
  const [otp, setOtp] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [notice, setNotice] = useState<string | null>(ssoError ? (SSO_ERROR_MESSAGES[ssoError] ?? "Sign-in failed. Please try again.") : null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sso, setSso] = useState<{ google: boolean; microsoft: boolean }>({ google: false, microsoft: false });

  // Sign-in options are deployment-configurable: the backend reports which
  // SSO providers are wired up, and only those buttons are rendered.
  useEffect(() => {
    fetch("/api/v1/auth/signin-config")
      .then((res) => (res.ok ? res.json() : null))
      .then((cfg) => {
        if (cfg) setSso({ google: !!cfg.google_sso, microsoft: !!cfg.microsoft_sso });
      })
      .catch(() => undefined);
  }, []);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      let mustChangePassword = false;
      if (challenge) {
        const result = await verifyMFA(challenge, code);
        mustChangePassword = !!result.user.must_change_password;
      } else {
        const result = await login(email, password);
        if ("mfa_required" in result) {
          setChallenge(result.challenge_token);
          setPassword("");
          return;
        }
        mustChangePassword = !!result.user.must_change_password;
      }
      router.push(mustChangePassword ? "/security?password_change=required" : "/apps");
    } catch (err) {
      setError(err instanceof Error ? err.message : "login failed");
    } finally {
      setBusy(false);
    }
  }

  async function onForgot(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await forgotPassword(email);
      setNotice(res.message || "If the account exists, a reset code has been sent to your email and phone.");
      setMode("reset");
    } catch (err) {
      setError(err instanceof Error ? err.message : "request failed");
    } finally {
      setBusy(false);
    }
  }

  async function onReset(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await resetPassword(email, otp, newPassword);
      setNotice("Password updated. Sign in with your new password.");
      setMode("login");
      setPassword("");
      setOtp("");
      setNewPassword("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "reset failed");
    } finally {
      setBusy(false);
    }
  }

  function restart() {
    setChallenge(""); setCode(""); setPassword(""); setError(null);
  }

  const ssoButtons = (sso.google || sso.microsoft) && (
    <>
      <div className="sso-row">
        {sso.google && <a className="sso-btn" href="/api/v1/auth/sso/google">
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/><path fill="#FBBC05" d="M5.84 14.1c-.22-.66-.35-1.36-.35-2.1s.13-1.44.35-2.1V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l3.66-2.84z"/><path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/></svg>
          Continue with Google
        </a>}
        {sso.microsoft && <a className="sso-btn" href="/api/v1/auth/sso/microsoft">
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><rect width="11" height="11" x="1" y="1" fill="#F25022"/><rect width="11" height="11" x="12" y="1" fill="#7FBA00"/><rect width="11" height="11" x="1" y="12" fill="#00A4EF"/><rect width="11" height="11" x="12" y="12" fill="#FFB900"/></svg>
          Continue with Microsoft
        </a>}
      </div>
      <div className="divider"><span>or sign in with email</span></div>
    </>
  );

  return (
    <main className="login-wrap">
      <aside className="login-side">
        <div className="brandline"><img src="/logo.png" alt="SA logo" /><span className="name">SA Portal</span></div>
        <div className="headline">
          <h2>Your business, configured your way.</h2>
          <p>Sales, people, field operations and finance in one secure workspace — goals, targets, approvals and travel all in a single portal.</p>
          <div className="features">{FEATURES.map((f) => <div className="feat" key={f.title}>
            <span className="dot"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><path d={f.icon} /></svg></span>
            <div><b>{f.title}</b><span>{f.desc}</span></div>
          </div>)}</div>
        </div>
        <div className="foot">© {new Date().getFullYear()} SA Group · Secure workplace</div>
      </aside>
      <section className="login-main">
        <div className="login-card">
          <div className="mark-lg"><img src="/logo.png" alt="SA logo" /></div>
          <h1>{challenge ? "Two-step verification" : mode === "login" ? "Sign in" : mode === "forgot" ? "Reset your password" : "Enter your reset code"}</h1>
          <div className="sub">{challenge
            ? "Enter the six-digit code from your authenticator app."
            : mode === "login"
              ? "Welcome back. Enter your work credentials to continue."
              : mode === "forgot"
                ? "We will send a six-digit reset code to your registered email and phone."
                : "Enter the code from your email or WhatsApp message and choose a new password."}</div>
          {!challenge && mode === "login" && ssoButtons}
          {notice && <p className="notice" role="status">{notice}</p>}
          {challenge ? (
            <form onSubmit={onSubmit}>
              <div className="field">
                <label htmlFor="mfa-code">Authenticator code</label>
                <input id="mfa-code" type="text" inputMode="numeric" autoComplete="one-time-code" placeholder="123456" value={code} required autoFocus maxLength={6} pattern="[0-9]{6}" onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
              </div>
              {error && <p className="error" role="alert">{error}</p>}
              <button disabled={busy}>{busy ? "Verifying…" : "Verify and sign in"}</button>
              <button type="button" className="ghost" onClick={restart}>Use different credentials</button>
            </form>
          ) : mode === "forgot" ? (
            <form onSubmit={onForgot}>
              <div className="field"><label htmlFor="email">Email or username</label><input id="email" type="text" placeholder="you@company.com" value={email} required autoFocus autoComplete="username" onChange={(e) => setEmail(e.target.value)} /></div>
              {error && <p className="error" role="alert">{error}</p>}
              <button disabled={busy}>{busy ? "Sending…" : "Send reset code"}</button>
              <button type="button" className="ghost" onClick={() => { setMode("login"); setError(null); }}>Back to sign in</button>
            </form>
          ) : mode === "reset" ? (
            <form onSubmit={onReset}>
              <div className="field"><label htmlFor="otp">Reset code</label><input id="otp" type="text" inputMode="numeric" placeholder="123456" value={otp} required autoFocus maxLength={6} pattern="[0-9]{6}" autoComplete="one-time-code" onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))} /></div>
              <div className="field"><label htmlFor="new-password">New password</label>
                <div className="password-wrap">
                  <input id="new-password" type={showPassword ? "text" : "password"} placeholder="At least 12 characters" value={newPassword} required autoComplete="new-password" onChange={(e) => setNewPassword(e.target.value)} />
                  <button type="button" className="peek" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword((v) => !v)}>
                    {showPassword ? <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg> : <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>}
                  </button>
                </div>
              </div>
              {error && <p className="error" role="alert">{error}</p>}
              <button disabled={busy}>{busy ? "Updating…" : "Update password"}</button>
              <button type="button" className="ghost" onClick={() => { setMode("forgot"); setError(null); }}>Resend code</button>
            </form>
          ) : (
            <form onSubmit={onSubmit}>
              <div className="field"><label htmlFor="email">Email or username</label><input id="email" type="text" placeholder="you@company.com or username" value={email} required autoFocus autoComplete="username" onChange={(e) => setEmail(e.target.value)} /></div>
              <div className="field"><label htmlFor="password">Password</label>
                <div className="password-wrap">
                  <input id="password" type={showPassword ? "text" : "password"} placeholder="••••••••" value={password} required autoComplete="current-password" onChange={(e) => setPassword(e.target.value)} />
                  <button type="button" className="peek" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword((v) => !v)}>
                    {showPassword ? <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg> : <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>}
                  </button>
                </div>
              </div>
              <div className="field-row-between">
                <span />
                <button type="button" className="linklike" onClick={() => { setMode("forgot"); setError(null); setNotice(null); }}>Forgot password?</button>
              </div>
              {error && <p className="error" role="alert">{error}</p>}
              <button disabled={busy}>{busy ? "Verifying…" : "Sign in"}</button>
            </form>
          )}
        </div>
      </section>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<main className="login-wrap" />}>
      <LoginInner />
    </Suspense>
  );
}
