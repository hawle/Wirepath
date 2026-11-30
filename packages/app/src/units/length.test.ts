import { describe, expect, it } from "vitest";
import { formatLength } from "./length.ts";

describe("formatLength", () => {
  it("shows millimetres as whole numbers", () => {
    expect(formatLength(2700, "mm")).toBe("2700 mm");
    expect(formatLength(0, "mm")).toBe("0 mm");
  });

  it("shows centimetres with at most one decimal", () => {
    expect(formatLength(2700, "cm")).toBe("270 cm");
    expect(formatLength(125, "cm")).toBe("12.5 cm");
  });

  it("shows metres with two decimals", () => {
    expect(formatLength(2700, "m")).toBe("2.70 m");
    expect(formatLength(-3450, "m")).toBe("-3.45 m");
  });
});
