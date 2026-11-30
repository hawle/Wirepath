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

  it("collects feet and inches: ' \" - / space and the letters of ft and in", () => {
    expect(type("40'")).toBe("40'");
    expect(type("40ft")).toBe("40ft");
    expect(type("12'8\"")).toBe("12'8\"");
    expect(type("9'-0\"")).toBe("9'-0\"");
    expect(type("12' 8\"")).toBe("12' 8\"");
    expect(type('3 1/2"')).toBe('3 1/2"');
    expect(type("8in")).toBe("8in");
  });

  it("takes those characters only after a number and only while they can still make a length", () => {
    for (const key of ["'", '"', "-", " ", "/", "f", "i"]) expect(typeKey("", key), key).toBeNull();
    expect(typeKey("40'", "'")).toBeNull();
    expect(typeKey("40'", "-")).toBe("40'-");
    expect(typeKey("40'-", "-")).toBeNull();
    expect(typeKey('8"', "5")).toBeNull();
    expect(typeKey("3m", "'")).toBeNull();
  });
});
