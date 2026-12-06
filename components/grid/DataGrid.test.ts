import { createElement, Fragment } from "react";
import { describe, expect, it } from "vitest";
import { gridNodeText } from "./DataGrid";

describe("gridNodeText", () => {
  it("extracts searchable text from nested rendered cells", () => {
    const cell = createElement(
      Fragment,
      null,
      createElement("div", null, "anitha@saportal.local"),
      createElement("span", null, "@anitha"),
    );

    expect(gridNodeText(cell)).toBe("anitha@saportal.local @anitha");
  });

  it("preserves numeric zero and joins array content", () => {
    expect(gridNodeText([0, " visits", null, false, 18.5])).toBe("0 visits 18.5");
  });

  it("ignores non-visible placeholder values", () => {
    expect(gridNodeText([null, undefined, true, false])).toBe("");
  });
});
