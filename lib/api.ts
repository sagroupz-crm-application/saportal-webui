export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8080").replace(/\/+$/, "");

// Import cycle safe: toast.ts has no dependency on this module.
import { toast } from "./toast";

export type Role =
  | "super_admin"
  | "hr_admin"
  | "md"
  | "manager"
  | "lead"
  | "marketing_user"
  | "employee";

export type SessionUser = {
  id: string;
  org_id: string;
  name: string;
  first_name?: string;
  last_name?: string;
  username?: string;
  email: string;
  role: Role;
  role_id?: string;
  role_name?: string;
  menus?: string[];
  workspace_id?: string;
  workspace_code?: string;
  workspace_name?: string;
  must_change_password?: boolean;
};

export type Tokens = {
  access_token?: string;
  refresh_token?: string;
  expires_in: number;
  user: SessionUser;
  csrf_token?: string;
};

export type LoginResult = Tokens | {
  mfa_required: true;
  challenge_token: string;
  expires_in: number;
};

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 0, code = "request_failed") {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

const USER_KEY = "sap_user";
const CSRF_KEY = "sap_csrf";
const REQUEST_TIMEOUT_MS = 20_000;

function clearLegacyTokens() {
  if (typeof window === "undefined") return;
  // One-way cleanup for sessions created by versions before HttpOnly cookies.
  localStorage.removeItem("sap_token");
  localStorage.removeItem("sap_refresh");
}

export function getUser(): SessionUser | null {
  if (typeof window === "undefined") return null;
  const raw = localStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    const user = JSON.parse(raw) as Partial<SessionUser>;
    if (!user || typeof user.id !== "string" || typeof user.email !== "string" || typeof user.role !== "string") {
      throw new Error("invalid stored user");
    }
    return user as SessionUser;
  } catch {
    localStorage.removeItem(USER_KEY);
    return null;
  }
}

export function updateSessionUser(patch: Partial<SessionUser>) {
  const current = getUser();
  if (current) {
    localStorage.setItem(USER_KEY, JSON.stringify({ ...current, ...patch }));
    window.dispatchEvent(new Event("session-user-changed"));
  }
}

function rememberSession(data: Tokens) {
  clearLegacyTokens();
  localStorage.setItem(USER_KEY, JSON.stringify(data.user));
  if (data.csrf_token) sessionStorage.setItem(CSRF_KEY, data.csrf_token);
}

function clearSession() {
  clearLegacyTokens();
  localStorage.removeItem(USER_KEY);
  sessionStorage.removeItem(CSRF_KEY);
}

export async function logout() {
  if (typeof window === "undefined") return;
  try {
    await fetchWithTimeout("/api/v1/auth/logout", { method: "POST", body: "{}" }, 5_000);
  } catch {
    // Local sign-out still proceeds when the server or network is unavailable.
  } finally {
    clearSession();
    window.location.href = "/";
  }
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

function csrfToken(): string {
  if (typeof window === "undefined") return "";
  const stored = sessionStorage.getItem(CSRF_KEY);
  if (stored) return stored;
  const pair = document.cookie.split("; ").find((v) => v.startsWith(`${CSRF_KEY}=`));
  return pair ? decodeURIComponent(pair.slice(CSRF_KEY.length + 1)) : "";
}

async function fetchWithTimeout(path: string, options: RequestInit = {}, timeoutMs = REQUEST_TIMEOUT_MS) {
  const controller = new AbortController();
  const callerSignal = options.signal;
  let timedOut = false;
  const forwardAbort = () => controller.abort(callerSignal?.reason);
  if (callerSignal?.aborted) forwardAbort();
  else callerSignal?.addEventListener("abort", forwardAbort, { once: true });
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const headers = new Headers(options.headers);
  headers.set("X-SA-Client", "web");
  const method = (options.method ?? "GET").toUpperCase();
  if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
    const csrf = csrfToken();
    if (csrf) headers.set("X-CSRF-Token", csrf);
  }

  try {
    return await fetch(`${API_URL}${path}`, { ...options, headers, credentials: "include", signal: controller.signal });
  } catch (error) {
    if (callerSignal?.aborted) throw error;
    if (timedOut) {
      throw new ApiError("The server took too long to respond. Check your connection and try again.", 408, "timeout");
    }
    if (isAbortError(error)) throw error;
    throw new ApiError("Cannot reach SA Portal. Check your connection or VPN, then try again.", 0, "network_unavailable");
  } finally {
    clearTimeout(timer);
    callerSignal?.removeEventListener("abort", forwardAbort);
  }
}

// Refresh the cookie session once, sharing the attempt across requests.
type RefreshResult = "success" | "expired" | "unavailable";
let refreshing: Promise<RefreshResult> | null = null;

async function tryRefresh(): Promise<RefreshResult> {
  try {
    const res = await fetchWithTimeout("/api/v1/auth/refresh", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    }, 15_000);
    if (!res.ok) return "expired";
    const data = (await res.json()) as Tokens;
    if (!data.user) return "expired";
    rememberSession(data);
    return "success";
  } catch {
    return "unavailable";
  }
}

async function authorizedFetch(path: string, options: RequestInit, allowRefresh: boolean): Promise<Response> {
  const headers = new Headers(options.headers);
  if (options.body && !(options.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const res = await fetchWithTimeout(path, { ...options, headers });
  const isAuthRequest = path.startsWith("/api/v1/auth/");
  if (res.status !== 401 || !allowRefresh || isAuthRequest || typeof window === "undefined") return res;

  refreshing ??= tryRefresh().finally(() => { refreshing = null; });
  const result = await refreshing;
  if (result === "success") return authorizedFetch(path, options, false);
  if (result === "unavailable") {
    throw new ApiError("Your session could not be refreshed because the server is unavailable. Try again before signing in again.", 0, "refresh_unavailable");
  }
  clearSession();
  window.location.href = "/";
  throw new ApiError("Your session has expired. Sign in again to continue.", 401, "session_expired");
}

async function responseError(res: Response): Promise<ApiError> {
  const text = await res.text().catch(() => "");
  let message = `Request failed (HTTP ${res.status})`;
  let code = "http_error";
  if (text) {
    try {
      const body = JSON.parse(text) as { error?: { message?: string; code?: string } };
      message = body.error?.message ?? message;
      code = body.error?.code ?? code;
    } catch {
      // Never expose an HTML proxy error or a response body in the UI.
    }
  }
  if (res.status === 403 && message.startsWith("Request failed")) message = "You do not have access to this action.";
  if (res.status >= 500 && message.startsWith("Request failed")) message = "The service is temporarily unavailable. Try again.";
  return new ApiError(message, res.status, code);
}

function showError(path: string, error: unknown) {
  if (typeof window === "undefined" || isAbortError(error) || path.startsWith("/api/v1/auth/")) return;
  toast.error(error instanceof Error ? error.message : "The request could not be completed.");
}

export async function api<T = unknown>(path: string, options: RequestInit = {}): Promise<T> {
  try {
    const res = await authorizedFetch(path, options, true);
    if (!res.ok) throw await responseError(res);
    if (res.status === 204) return undefined as T;
    return await res.json() as T;
  } catch (error) {
    showError(path, error);
    throw error;
  }
}

// Original passwords are sent only to the identity API over HTTPS. Browser-side
// hashing is not a security boundary and would hide the real password from policy checks.
export async function login(email: string, password: string, workspace = ""): Promise<LoginResult> {
  const data = await api<LoginResult>("/api/v1/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password, workspace }),
  });
  if ("mfa_required" in data) {
    if (!data.challenge_token) throw new ApiError("The MFA challenge was incomplete. Try again.", 502, "invalid_mfa_response");
    return data;
  }
  if (!data.user) throw new ApiError("The sign-in response was incomplete. Try again.", 502, "invalid_login_response");
  rememberSession(data);
  return data;
}

// Request a password-reset OTP (delivered by email and WhatsApp/SMS).
export async function forgotPassword(email: string): Promise<{ message: string }> {
  return api<{ message: string }>("/api/v1/auth/forgot-password", {
    method: "POST",
    body: JSON.stringify({ email }),
  });
}

// Reset the password with the OTP received over email / WhatsApp / SMS.
export async function resetPassword(email: string, otp: string, newPassword: string): Promise<{ reset: boolean }> {
  return api<{ reset: boolean }>("/api/v1/auth/reset-password", {
    method: "POST",
    body: JSON.stringify({ email, otp, new_password: newPassword }),
  });
}

export async function changePassword(currentPassword: string, newPassword: string) {
  return api<{ must_change_password: boolean }>("/api/v1/auth/change-password", {
    method: "POST",
    body: JSON.stringify({
      current_password: currentPassword,
      new_password: newPassword,
    }),
  });
}

export async function verifyMFA(challengeToken: string, code: string): Promise<Tokens> {
  const data = await api<Tokens>("/api/v1/auth/mfa/verify", {
    method: "POST",
    body: JSON.stringify({ challenge_token: challengeToken, code }),
  });
  if (!data.user) throw new ApiError("The MFA response was incomplete. Try again.", 502, "invalid_mfa_response");
  rememberSession(data);
  return data;
}

// Download an authenticated file using the same cookie refresh behavior.
export async function download(path: string, filename: string, signal?: AbortSignal) {
  try {
    const res = await authorizedFetch(path, { signal }, true);
    if (!res.ok) throw await responseError(res);
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    anchor.style.display = "none";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
  } catch (error) {
    showError(path, error);
    throw error;
  }
}

export function badge(status: string): string {
  switch (status) {
    case "approved":
    case "tier2_approved":
    case "completed":
    case "active":
      return "green";
    case "pending_approval":
    case "submitted":
    case "tier1_approved":
      return "amber";
    case "rejected":
    case "on_hold":
      return "red";
    case "in_transit":
    case "planned":
      return "blue";
    default:
      return "gray";
  }
}
