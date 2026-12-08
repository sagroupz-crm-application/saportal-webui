"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { API_URL } from "@/lib/api";

type Prefill = {
  candidate_name: string;
  candidate_email: string;
  job_title: string;
  joining_date: string;
  company: string;
};

function RegisterInner() {
  const router = useRouter();
  const params = useSearchParams();
  const token = params.get("token") ?? "";

  const [prefill, setPrefill] = useState<Prefill | null>(null);
  const [invalid, setInvalid] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!token) { setInvalid("This registration link is missing its token."); return; }
    fetch(`${API_URL}/api/v1/candidates/register?token=${encodeURIComponent(token)}`)
      .then(async (res) => {
        if (!res.ok) {
          const body = await res.json().catch(() => null);
          throw new Error(body?.error?.message ?? "This registration link is invalid or expired.");
        }
        return res.json() as Promise<Prefill>;
      })
      .then(setPrefill)
      .catch((e: Error) => setInvalid(e.message));
  }, [token]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (password !== confirm) { setError("Passwords do not match."); return; }
    setBusy(true);
    try {
      const res = await fetch(`${API_URL}/api/v1/candidates/register?token=${encodeURIComponent(token)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error?.message ?? "Registration failed.");
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="login-wrap">
      <aside className="login-side">
        <div className="brandline"><img src="/logo.png" alt="SA logo" /><span className="name">SA Portal</span></div>
        <div className="headline">
          <h2>You are one step away from joining.</h2>
          <p>Set your password to activate your account, then complete your onboarding registration — personal details, education, experience, documents — all in one place.</p>
        </div>
        <div className="foot">© {new Date().getFullYear()} SA Group · Secure client workspaces</div>
      </aside>
      <section className="login-main">
        <div className="login-card">
          <div className="mark-lg"><img src="/logo.png" alt="SA logo" /></div>
          {invalid ? <>
            <h1>Link not valid</h1>
            <div className="sub">{invalid}</div>
            <p className="error" role="alert">Please contact your HR team for a new registration link.</p>
            <button type="button" onClick={() => router.push("/")}>Back to sign in</button>
          </> : done ? <>
            <h1>Account ready</h1>
            <div className="sub">Your account is set up{prefill ? ` for ${prefill.job_title}` : ""}. Sign in with your email and the password you just chose — the onboarding checklist will be waiting for you.</div>
            <button onClick={() => router.push("/")}>Sign in now</button>
          </> : <>
            <h1>Create your account</h1>
            <div className="sub">
              {prefill ? (
                <>
                  Welcome, <b>{prefill.candidate_name}</b>. Set a password for <b>{prefill.candidate_email}</b>.
                  {prefill.job_title && <> Offered position: <b>{prefill.job_title}</b>.</>}
                  {prefill.joining_date && <> Joining date: {prefill.joining_date}.</>}
                </>
              ) : "Loading your invitation…"}
            </div>
            <form onSubmit={onSubmit}>
              <div className="field"><label htmlFor="pw">Choose a password</label><input id="pw" type="password" placeholder="At least 12 characters, mixed case + number + symbol" value={password} required minLength={12} autoComplete="new-password" onChange={(e) => setPassword(e.target.value)} /></div>
              <div className="field"><label htmlFor="pw2">Confirm password</label><input id="pw2" type="password" placeholder="Repeat your password" value={confirm} required minLength={12} autoComplete="new-password" onChange={(e) => setConfirm(e.target.value)} /></div>
              {error && <p className="error" role="alert">{error}</p>}
              <button disabled={busy || !prefill}>{busy ? "Creating account…" : "Create account"}</button>
            </form>
          </>}
        </div>
      </section>
    </main>
  );
}

export default function RegisterPage() {
  return <Suspense fallback={<main className="login-wrap"><section className="login-main"><div className="login-card"><div className="sub">Loading…</div></div></section></main>}>
    <RegisterInner />
  </Suspense>;
}
