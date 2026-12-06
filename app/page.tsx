"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { login, verifyMFA } from "@/lib/api";

const FEATURES = [
  { title: "Sales that fit your process", desc: "Configurable pipelines, products, quotations and approval workflows.", icon: "M4 20V10M10 20V4M16 20v-7M21 20H3" },
  { title: "People, time and field work", desc: "Attendance, leave, timesheets, payroll and location-aware visits.", icon: "M12 21s-7-5.1-7-11a7 7 0 0 1 14 0c0 5.9-7 11-7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z" },
  { title: "A workspace for every client", desc: "Isolated data, dynamic roles, custom fields and client-owned policies.", icon: "M12 3l8 3v6c0 4.5-3.2 7.7-8 9-4.8-1.3-8-4.5-8-9V6z" },
];

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [workspace, setWorkspace] = useState("");
  const [challenge, setChallenge] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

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
        const result = await login(email, password, workspace.trim());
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

  function restart() {
    setChallenge(""); setCode(""); setPassword(""); setError(null);
  }

  return (
    <main className="login-wrap">
      <aside className="login-side">
        <div className="brandline"><img src="/logo.png" alt="SA logo" /><span className="name">SA Portal</span></div>
        <div className="headline">
          <h2>Your business, configured your way.</h2>
          <p>Sales, people, field operations and finance in one secure workspace — with every client controlling its own modules, hierarchy and rules.</p>
          <div className="features">{FEATURES.map((f) => <div className="feat" key={f.title}>
            <span className="dot"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><path d={f.icon} /></svg></span>
            <div><b>{f.title}</b><span>{f.desc}</span></div>
          </div>)}</div>
        </div>
        <div className="foot">© {new Date().getFullYear()} SA Group · Secure client workspaces</div>
      </aside>
      <section className="login-main">
        <div className="login-card">
          <div className="mark-lg"><img src="/logo.png" alt="SA logo" /></div>
          <h1>{challenge ? "Two-step verification" : "Sign in"}</h1>
          <div className="sub">{challenge ? "Enter the six-digit code from your authenticator app." : "Welcome back. Enter your work credentials to continue."}</div>
          <form onSubmit={onSubmit}>
            {challenge ? <div className="field">
              <label htmlFor="mfa-code">Authenticator code</label>
              <input id="mfa-code" type="text" inputMode="numeric" autoComplete="one-time-code" placeholder="123456" value={code} required autoFocus maxLength={6} pattern="[0-9]{6}" onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
            </div> : <>
              <div className="field"><label htmlFor="email">Email or username</label><input id="email" type="text" placeholder="you@company.com or username" value={email} required autoFocus autoComplete="username" onChange={(e) => setEmail(e.target.value)} /></div>
              <div className="field"><label htmlFor="password">Password</label><input id="password" type="password" placeholder="••••••••" value={password} required autoComplete="current-password" onChange={(e) => setPassword(e.target.value)} /></div>
              <div className="field"><label htmlFor="workspace">Client workspace code <span className="muted">(optional)</span></label><input id="workspace" type="text" placeholder="Required only for shared credentials" value={workspace} autoComplete="organization" onChange={(e) => setWorkspace(e.target.value)} /></div>
            </>}
            {error && <p className="error" role="alert">{error}</p>}
            <button disabled={busy}>{busy ? "Verifying…" : challenge ? "Verify and sign in" : "Sign in"}</button>
            {challenge && <button type="button" className="ghost" onClick={restart}>Use different credentials</button>}
          </form>
        </div>
      </section>
    </main>
  );
}
