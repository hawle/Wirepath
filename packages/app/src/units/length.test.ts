import { describe, expect, it } from "vitest";
import { formatCableLength, formatLength, parseLength } from "./length.ts";

describe("formatCableLength", () => {
  it("shows cable lengths in metres to one decimal, whatever the project unit", () => {
    expect(formatCableLength(1940)).toBe("1.9 m");
    expect(formatCableLength(12_960)).toBe("13.0 m");
    expect(formatCableLength(40)).toBe("0.0 m");
  });
});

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

  it("shows a third decimal in metres only when whole centimetres would hide millimetres", () => {
    expect(formatLength(2705, "m")).toBe("2.705 m");
    expect(formatLength(-2705, "m")).toBe("-2.705 m");
  });
});

describe("parseLength", () => {
  it("reads 600, 60cm, 0,6m and 0.6 m as 600 mm in a mm project", () => {
    for (const text of ["600", "60cm", "0,6m", "0.6 m", " 600 mm "]) {
      expect(parseLength(text, "mm"), text).toBe(600);
    }
  });

  it("reads a bare number in the project unit", () => {
    expect(parseLength("60", "cm")).toBe(600);
    expect(parseLength("0,6", "m")).toBe(600);
    expect(parseLength("600", "mm")).toBe(600);
  });

  it("lets a typed unit win over the project unit", () => {
    expect(parseLength("2.7m", "cm")).toBe(2700);
    expect(parseLength("15 CM", "m")).toBe(150);
  });

  it("rounds to whole millimetres and keeps the sign", () => {
    expect(parseLength("1.0005 m", "mm")).toBe(1001);
    expect(parseLength("-0.5m", "mm")).toBe(-500);
    expect(parseLength("12.34 cm", "mm")).toBe(123);
  });

  it("refuses text that is not a length", () => {
    for (const text of ["", " ", "abc", "6 0", "1,000.5", "5 km", "m", "1e3", "--5", "0.6 mm cm"]) {
      expect(parseLength(text, "mm"), text).toBeNull();
    }
  });

  it("reads feet and inches, always as whole millimetres, whatever the project unit", () => {
    const cases: [string, number][] = [
      ["40'", 12192],
      ["40ft", 12192],
      ["40 FT", 12192],
      ["30'", 9144],
      ["9'-0\"", 2743],
      ["12'8\"", 3861],
      ["12' 8\"", 3861],
      ["12'8in", 3861],
      ["12' - 8\"", 3861],
      ['8"', 203],
      ["8in", 203],
      ["5.5'", 1676],
      ["5,5'", 1676],
      ['3 1/2"', 89],
      ['1/2"', 13],
      ["2'3 1/2\"", 699],
      ['-8"', -203],
    ];
    for (const unit of ["mm", "cm", "m"] as const) {
      for (const [text, mm] of cases) expect(parseLength(text, unit), `${text} (${unit})`).toBe(mm);
    }
  });

  it("refuses imperial junk", () => {
    for (const text of [
      "40''",
      "'8",
      "12'-",
      '8""',
      "12'8",
      '1/0"',
      "ft",
      "in",
      "12'8'",
      "3 1/2",
      "12\"8'",
    ]) {
      expect(parseLength(text, "mm"), text).toBeNull();
    }
  });

  it("round-trips what formatLength shows", () => {
    for (const unit of ["mm", "cm", "m"] as const) {
      for (const mm of [2700, 2705, -450, 0]) {
        expect(parseLength(formatLength(mm, unit), unit), `${mm} ${unit}`).toBe(mm);
      }
    }
  });
});
