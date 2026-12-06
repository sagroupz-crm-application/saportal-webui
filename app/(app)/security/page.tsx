"use client";

import { useEffect, useState } from "react";
import { ShieldCheck, KeyRound, Copy } from "lucide-react";
import { api, changePassword as changeAccountPassword, getUser, updateSessionUser } from "@/lib/api";
import { passwordStrength } from "@/lib/password";
import { toast } from "@/lib/toast";

export default function SecurityPage() {
  const [enabled, setEnabled] = useState(false); const [loaded, setLoaded] = useState(false); const [secret, setSecret] = useState(""); const [authURL, setAuthURL] = useState(""); const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false); const [error, setError] = useState(""); const [mustChange, setMustChange] = useState(false);
  const [passwords, setPasswords] = useState({ current: "", next: "", confirm: "" }); const [showPassword, setShowPassword] = useState(false);
  async function load() { try { const result = await api<{ enabled: boolean }>("/api/v1/auth/mfa"); setEnabled(result.enabled); } catch (e) { setError(e instanceof Error ? e.message : "Security settings could not be loaded."); } finally { setLoaded(true); } }
  useEffect(() => { setMustChange(!!getUser()?.must_change_password); void load(); }, []);
  async function setup() { setBusy(true); setError(""); try { const result = await api<{ secret: string; otpauth_url: string }>("/api/v1/auth/mfa/setup", { method: "POST", body: "{}" }); setSecret(result.secret); setAuthURL(result.otpauth_url); setCode(""); } catch (e) { setError(e instanceof Error ? e.message : "Setup failed"); } finally { setBusy(false); } }
  async function enable() { setBusy(true); setError(""); try { await api("/api/v1/auth/mfa/enable", { method: "POST", body: JSON.stringify({ code }) }); setEnabled(true); setSecret(""); setAuthURL(""); setCode(""); toast.success("Two-step verification is now enabled."); } catch (e) { setError(e instanceof Error ? e.message : "Verification failed"); } finally { setBusy(false); } }
  async function disable() { setBusy(true); setError(""); try { await api("/api/v1/auth/mfa/disable", { method: "POST", body: JSON.stringify({ code }) }); setEnabled(false); setCode(""); toast.success("Two-step verification has been disabled."); } catch (e) { setError(e instanceof Error ? e.message : "Verification failed"); } finally { setBusy(false); } }
  async function copySecret() { await navigator.clipboard.writeText(secret); toast.success("Authenticator key copied."); }
  async function changePassword(e: React.FormEvent) {
    e.preventDefault(); setError("");
    if (passwords.next.length < 12) { setError("New password must contain at least 12 characters."); return; }
    if (passwords.next !== passwords.confirm) { setError("New password and confirmation do not match."); return; }
    if (passwords.current === passwords.next) { setError("Choose a new password different from the current password."); return; }
    setBusy(true);
    try {
      await changeAccountPassword(passwords.current, passwords.next);
      updateSessionUser({ must_change_password: false }); setMustChange(false); setPasswords({ current: "", next: "", confirm: "" }); toast.success("Password changed. Use the new password the next time you sign in.");
    } catch (err) { setError(err instanceof Error ? err.message : "Password change failed"); } finally { setBusy(false); }
  }
  const strength = passwordStrength(passwords.next);
  return <div>
    <div className="page-head"><div className="breadcrumb">Account / Security</div><h1>Security & MFA</h1><div className="sub">Manage your password and protect your account with a time-based authenticator code.</div></div>
    {error && <div className="error-banner" role="alert">{error}<button className="link-button" onClick={() => setError("")}>Dismiss</button></div>}
    {mustChange && <div className="error-banner" role="alert">Your administrator requires a password change. Choose a new password before continuing with other work.</div>}
    <section className="card" style={{ maxWidth: 760 }}><div className="section-head"><div><h2><KeyRound size={20} /> Change password</h2><p>Use a unique password with at least 12 characters. Neither password is included in audit logs.</p></div></div>
      <form onSubmit={changePassword}>
        <div className="field"><label htmlFor="current-password">Current password<span className="required-mark">*</span></label><input id="current-password" required type={showPassword ? "text" : "password"} autoComplete="current-password" value={passwords.current} onChange={(e) => setPasswords({ ...passwords, current: e.target.value })} /></div>
        <div className="field-row"><div className="field"><label htmlFor="new-password">New password<span className="required-mark">*</span></label><input id="new-password" required minLength={12} type={showPassword ? "text" : "password"} autoComplete="new-password" value={passwords.next} onChange={(e) => setPasswords({ ...passwords, next: e.target.value })} /></div><div className="field"><label htmlFor="confirm-password">Confirm new password<span className="required-mark">*</span></label><input id="confirm-password" required minLength={12} type={showPassword ? "text" : "password"} autoComplete="new-password" value={passwords.confirm} onChange={(e) => setPasswords({ ...passwords, confirm: e.target.value })} /></div></div>
        <div className="password-strength" aria-hidden="true"><span style={{ width: `${strength.score * 25}%` }} /></div><p className="field-help">{strength.label} · {strength.hint}</p>
        <label className="dynamic-check"><input type="checkbox" checked={showPassword} onChange={(e) => setShowPassword(e.target.checked)} />Show passwords</label>
        <button disabled={busy || !passwords.current || !passwords.next || !passwords.confirm}>{busy ? "Updating…" : "Change password"}</button>
      </form>
    </section>
    <section className="card" style={{ maxWidth: 760 }}><div className="section-head"><div><h2><ShieldCheck size={20} /> Two-step verification</h2><p>Use an authenticator such as Microsoft Authenticator, Google Authenticator, or another TOTP-compatible app.</p></div><span className={`badge ${enabled ? "green" : "gray"}`}>{enabled ? "Enabled" : "Not enabled"}</span></div>
      {!loaded ? <div className="empty-state">Checking your security settings…</div> : enabled ? <><div className="rule-preview"><strong>Your account is protected</strong><span>After your password, SA Portal will request a six-digit authenticator code.</span></div><div className="field" style={{ maxWidth: 280, marginTop: 18 }}><label htmlFor="disable-code">Current authenticator code</label><input id="disable-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="123456" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} /></div><button className="ghost danger" disabled={busy || code.length !== 6} onClick={disable}>Disable two-step verification</button></> : secret ? <><ol style={{ lineHeight: 1.7, paddingLeft: 22 }}><li>Open your authenticator app and choose <strong>Enter a setup key</strong>.</li><li>Copy this key into the app. The key is shown only during this setup.</li></ol><div className="rule-preview" style={{ wordBreak: "break-all" }}><strong style={{ fontFamily: "monospace", fontSize: 16 }}>{secret}</strong><button className="small ghost" onClick={copySecret}><Copy size={14} /> Copy key</button></div><details className="muted" style={{ margin: "12px 0" }}><summary>Manual authenticator URI</summary><code style={{ wordBreak: "break-all" }}>{authURL}</code></details><div className="field" style={{ maxWidth: 280 }}><label htmlFor="enable-code">Six-digit code from the app</label><input id="enable-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="123456" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} /></div><button disabled={busy || code.length !== 6} onClick={enable}>Verify and enable</button><button className="ghost" disabled={busy} onClick={() => { setSecret(""); setAuthURL(""); setCode(""); }}>Cancel setup</button></> : <button disabled={busy} onClick={setup}><KeyRound size={16} /> Set up authenticator</button>}
    </section>
    <section className="card" style={{ maxWidth: 760 }}><div className="section-head"><div><h2>Session protection</h2><p>Use a unique password and two-step verification to protect your account. Always sign out on a shared device; signing out clears the current browser session.</p></div></div></section>
  </div>;
}
