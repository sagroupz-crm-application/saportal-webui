import { describe, expect, it } from "vitest";
import { customerDirectionsUrl, formatLocationType } from "./customer-locations";

describe("customer location navigation", () => {
  it("builds an external directions URL with the exact destination", () => {
    expect(customerDirectionsUrl(13.0067, 80.2206)).toBe("https://www.google.com/maps/dir/?api=1&destination=13.0067,80.2206");
  });

  it("does not navigate to invalid or placeholder coordinates", () => {
    expect(customerDirectionsUrl(0, 0)).toBe("");
    expect(customerDirectionsUrl(91, 80)).toBe("");
    expect(customerDirectionsUrl("not-a-latitude", 80)).toBe("");
  });

  it("labels every supported destination type", () => {
    expect(["office", "branch", "site", "other"].map(formatLocationType)).toEqual(["Office", "Branch", "Site", "Other"]);
  });
});
