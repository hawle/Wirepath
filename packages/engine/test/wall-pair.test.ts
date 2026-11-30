import { describe, expect, it } from "vitest";
import { cornerOf, partnerEnds, trimToLast } from "../src/index.ts";

describe("partnerEnds", () => {
  const face = { a: { x: 0, y: 0 }, b: { x: 4000, y: 0 } };

  it("is parallel to the face, a thickness away on the given side (1: below a face along +x)", () => {
    expect(partnerEnds(face, 1, 200)).toEqual({ a: { x: 0, y: 200 }, b: { x: 4000, y: 200 } });
    expect(partnerEnds(face, -1, 200)).toEqual({ a: { x: 0, y: -200 }, b: { x: 4000, y: -200 } });
  });

  it("keeps whole millimetres on a slanted face", () => {
    const slanted = { a: { x: 0, y: 0 }, b: { x: 3000, y: 4000 } };
    expect(partnerEnds(slanted, -1, 250)).toEqual({ a: { x: 200, y: -150 }, b: { x: 3200, y: 3850 } });
  });
});

describe("cornerOf", () => {
  it("is where the lines of two partners meet", () => {
    const first = { a: { x: 0, y: 240 }, b: { x: 3000, y: 240 } };
    const next = { a: { x: 3240, y: 0 }, b: { x: 3240, y: 3000 } };
    expect(cornerOf(first, next)).toEqual({ x: 3240, y: 240 });
  });

  it("is null for parallel partners", () => {
    const first = { a: { x: 0, y: 240 }, b: { x: 3000, y: 240 } };
    const next = { a: { x: 3000, y: 240 }, b: { x: 6000, y: 240 } };
    expect(cornerOf(first, next)).toBeNull();
  });
});

describe("trimToLast", () => {
  // Faces (0,0)-(3000,0) and (3000,0)-(3000,3000); the first partner 240 below, the next 240 right.
  const last = { partner: { a: { x: 0, y: 240 }, b: { x: 3000, y: 240 } }, side: 1 as const };
  const next = { partner: { a: { x: 3240, y: 0 }, b: { x: 3240, y: 3000 } }, side: 1 as const };
  const start = { x: 3000, y: 0 };

  it("meets the partners at their corner: the new one starts there, the last one ends there", () => {
    expect(trimToLast(last, last.partner, start, next)).toEqual({
      ends: { a: { x: 3240, y: 240 }, b: { x: 3240, y: 3000 } },
      shortened: { a: { x: 0, y: 240 }, b: { x: 3240, y: 240 } },
    });
  });

  it("does nothing on the other side, for a stored face that changed, or for parallel partners", () => {
    expect(trimToLast(last, last.partner, start, { ...next, side: -1 })).toBeNull();
    expect(trimToLast(last, undefined, start, next)).toBeNull();
    expect(trimToLast(last, { a: { x: 1, y: 240 }, b: last.partner.b }, start, next)).toBeNull();
    const parallel = { partner: { a: { x: 3000, y: 240 }, b: { x: 6000, y: 240 } }, side: 1 as const };
    expect(trimToLast(last, last.partner, start, parallel)).toBeNull();
  });

  it("does nothing when the corner lies past the new partner's end or too far from the face start", () => {
    const short = { partner: { a: { x: 3240, y: -500 }, b: { x: 3240, y: 100 } }, side: 1 as const };
    expect(trimToLast(last, last.partner, start, short)).toBeNull();
    expect(trimToLast(last, last.partner, { x: 9000, y: 9000 }, next)).toBeNull();
  });
});
