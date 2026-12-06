import { describe, expect, it } from "vitest";
import { mondayOf } from "./date";

describe("mondayOf", () => {
  it("keeps a Monday on the same calendar date", () => {
    expect(mondayOf("2026-11-30")).toBe("2026-11-30");
  });

  it("finds the preceding Monday midweek", () => {
    expect(mondayOf("2026-12-02T00:00:00")).toBe("2026-11-30");
  });

  it("handles month and year boundaries", () => {
    expect(mondayOf("2027-01-01")).toBe("2026-12-28");
  });
});
