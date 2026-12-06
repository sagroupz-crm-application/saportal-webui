import { beforeEach, describe, expect, it, vi } from "vitest";
import { api, changePassword, login, verifyMFA } from "./api";

const user = {
  id: "00000000-0000-0000-0000-000000000001",
  org_id: "00000000-0000-0000-0000-000000000001",
  name: "Test Admin",
  email: "admin@example.test",
  role: "super_admin",
};

function response(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => JSON.stringify(body),
  } as Response;
}

describe("web cookie authentication", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    localStorage.setItem("sap_token", "legacy-access");
    localStorage.setItem("sap_refresh", "legacy-refresh");
  });

  it("does not persist bearer tokens and sends credentialed requests", async () => {
    const fetchMock = vi.fn().mockResolvedValue(response({ user, expires_in: 900, csrf_token: "csrf-one" }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await login("admin@example.test", "StrongPass!2026", "SA");
    expect("user" in result && result.user.id).toBe(user.id);
    expect(localStorage.getItem("sap_token")).toBeNull();
    expect(localStorage.getItem("sap_refresh")).toBeNull();
    expect(sessionStorage.getItem("sap_csrf")).toBe("csrf-one");
    const [, init] = fetchMock.mock.calls[0];
    expect(init.credentials).toBe("include");
    expect(new Headers(init.headers).get("X-SA-Client")).toBe("web");
    expect(new Headers(init.headers).get("Authorization")).toBeNull();
  });

  it("sends the original login password without browser-side derivation", async () => {
    const fetchMock = vi.fn().mockResolvedValue(response({ user, expires_in: 900, csrf_token: "csrf-raw" }));
    vi.stubGlobal("fetch", fetchMock);
    const password = "StrongPass!2026";
    await login("admin@example.test", password, "SA");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/api/v1/auth/login");
    expect(JSON.parse(init.body)).toEqual({ email: "admin@example.test", password, workspace: "SA" });
    expect(JSON.parse(init.body).password).not.toMatch(/^[a-f0-9]{64}$/);
  });

  it("sends original current and new passwords for policy-checked changes", async () => {
    const fetchMock = vi.fn().mockResolvedValue(response({ must_change_password: false }));
    vi.stubGlobal("fetch", fetchMock);
    const currentPassword = "StrongPass!2026";
    const newPassword = "Strong🔐Pass2027!";
    await changePassword(currentPassword, newPassword);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/api/v1/auth/change-password");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual({ current_password: currentPassword, new_password: newPassword });
  });

  it("holds session creation until the MFA challenge is verified", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response({ mfa_required: true, challenge_token: "challenge", expires_in: 300 }, 202))
      .mockResolvedValueOnce(response({ user, expires_in: 900, csrf_token: "csrf-mfa" }));
    vi.stubGlobal("fetch", fetchMock);
    const first = await login("admin@example.test", "StrongPass!2026");
    expect("mfa_required" in first && first.mfa_required).toBe(true);
    expect(localStorage.getItem("sap_user")).toBeNull();
    await verifyMFA("challenge", "123456");
    expect(localStorage.getItem("sap_token")).toBeNull();
    expect(JSON.parse(localStorage.getItem("sap_user") ?? "{}").id).toBe(user.id);
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ challenge_token: "challenge", code: "123456" });
  });

  it("refreshes through the cookie endpoint and retries the original request", async () => {
    localStorage.setItem("sap_user", JSON.stringify(user));
    sessionStorage.setItem("sap_csrf", "old-csrf");
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response({ error: { code: "unauthorized", message: "expired" } }, 401))
      .mockResolvedValueOnce(response({ user, expires_in: 900, csrf_token: "new-csrf" }))
      .mockResolvedValueOnce(response({ data: [user] }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await api<{ data: unknown[] }>("/api/v1/users");
    expect(result.data).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls[0][0]).toContain("/api/v1/users");
    expect(fetchMock.mock.calls[1][0]).toContain("/api/v1/auth/refresh");
    expect(fetchMock.mock.calls[1][1].body).toBe("{}");
    expect(fetchMock.mock.calls.every((call) => call[1].credentials === "include")).toBe(true);
    expect(sessionStorage.getItem("sap_csrf")).toBe("new-csrf");
  });

  it("sends the CSRF header on cookie-backed mutations", async () => {
    localStorage.setItem("sap_user", JSON.stringify(user));
    sessionStorage.setItem("sap_csrf", "mutation-csrf");
    const fetchMock = vi.fn().mockResolvedValue(response({ data: [] }));
    vi.stubGlobal("fetch", fetchMock);
    await api("/api/v1/users", { method: "POST", body: JSON.stringify({ name: "New user" }) });
    const headers = new Headers(fetchMock.mock.calls[0][1].headers);
    expect(headers.get("X-CSRF-Token")).toBe("mutation-csrf");
    expect(headers.get("Authorization")).toBeNull();
  });
});
