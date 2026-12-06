import { describe, expect, it } from "vitest";
import { normalizeWebhookHosts } from "./WebhookSecurityEditor";

describe("webhook allowlist normalization", () => {
  it("normalizes case and removes blank lines and duplicates", () => {
    expect(normalizeWebhookHosts(" Hooks.Example.com \n\nhooks.example.com\napi.client.in")).toEqual(["hooks.example.com", "api.client.in"]);
  });

  it.each([
    "https://hooks.example.com",
    "hooks.example.com:443",
    "hooks.example.com/path",
    "user@hooks.example.com",
    "*.example.com",
    "hooks.example.com,api.example.com",
  ])("rejects anything other than an exact hostname: %s", (value) => {
    expect(() => normalizeWebhookHosts(value)).toThrow(/valid hostname/);
  });

  it("allows an empty list to deny all outbound webhooks", () => {
    expect(normalizeWebhookHosts("\n  \n")).toEqual([]);
  });
});
