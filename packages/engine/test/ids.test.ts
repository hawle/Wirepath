import { describe, expect, it } from "vitest";
import { compareIds } from "../src/ids.ts";

/** The order as first written: split into digit runs and text runs with a regex. */
function byParts(a: string, b: string): number {
  const partsA = a.match(/\d+|\D+/g) ?? [];
  const partsB = b.match(/\d+|\D+/g) ?? [];
  for (let i = 0; i < Math.min(partsA.length, partsB.length); i++) {
    const [x, y] = [partsA[i]!, partsB[i]!];
    if (x === y) continue;
    const bothNumbers = /^\d/.test(x) && /^\d/.test(y);
    if (bothNumbers && Number(x) !== Number(y)) return Number(x) - Number(y);
    if (!bothNumbers) return x < y ? -1 : 1;
  }
  if (partsA.length !== partsB.length) return partsA.length - partsB.length;
  return a < b ? -1 : a > b ? 1 : 0;
}

describe("compareIds", () => {
  it("orders digit runs as numbers and text as text", () => {
    const ids = [
      "level-10",
      "level-2",
      "box:space-3:room-junction:2.5",
      "box:space-3:room-junction:1.5",
      "a",
      "a-1",
    ];
    expect([...ids].sort(compareIds)).toEqual([
      "a",
      "a-1",
      "box:space-3:room-junction:1.5",
      "box:space-3:room-junction:2.5",
      "level-2",
      "level-10",
    ]);
  });

  it("gives the same order as splitting into parts, on every pair of a mixed set", () => {
    const ids = [
      "",
      "a",
      "b",
      "1",
      "01",
      "001",
      "10",
      "9",
      "a1",
      "a01",
      "a1b",
      "a1b2",
      "a10",
      "1a",
      "01a",
      "device-2",
      "device-12",
      "device-12a",
      "cable:circuit-3:feeder:box:space-1:room-junction:1.5:device-7",
      "cable:circuit-3:feeder:box:space-1:room-junction:2.5:device-7",
      "drill:wall:wall-face-3:0:1200:100:250",
      "drill:ceiling:level-1:-120:45",
      "x-",
      "x--1",
      "-1",
    ];
    for (const a of ids)
      for (const b of ids)
        expect([a, b, Math.sign(compareIds(a, b))]).toEqual([a, b, Math.sign(byParts(a, b))]);
  });
});
