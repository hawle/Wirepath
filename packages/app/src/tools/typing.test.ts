import { describe, expect, it } from "vitest";
import { typeKey } from "./typing.ts";

const type = (keys: string, start = "") =>
  [...keys].reduce<string | null>((typed, key) => (typed === null ? null : typeKey(typed, key)), start);

describe("typing a value while drawing", () => {
  it("collects digits, a decimal comma or point, and a unit after the number", () => {
    expect(type("3.2m")).toBe("3.2m");
    expect(type("60cm")).toBe("60cm");
    expect(type("2,4")).toBe("2,4");
    expect(type("600mm")).toBe("600mm");
  });

  it("takes a unit letter only after a number, so tool keys still work when nothing is typed", () => {
    expect(typeKey("", "m")).toBeNull();
    expect(typeKey("", "c")).toBeNull();
    expect(typeKey("", "w")).toBeNull();
  });

  it("takes nothing after the unit is complete, and no letters that are not a unit", () => {
    expect(typeKey("3m", "5")).toBeNull();
    expect(typeKey("3cm", "m")).toBeNull();
    expect(typeKey("3", "x")).toBeNull();
    expect(typeKey("3", "Enter")).toBeNull();
  });
});
