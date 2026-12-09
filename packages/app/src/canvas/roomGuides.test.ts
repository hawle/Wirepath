import { describe, expect, it } from "vitest";
import { guideLines, roomGuides } from "./roomGuides.ts";

/** An L-shaped room: 4000 wide along the top, its right half only 1200 deep, its left half 3000. */
const lRoom = {
  outline: [
    { x: 0, y: 0 },
    { x: 4000, y: 0 },
    { x: 4000, y: 1200 },
    { x: 2000, y: 1200 },
    { x: 2000, y: 3000 },
    { x: 0, y: 3000 },
  ],
  holes: [],
};

describe("room guides", () => {
  it("puts ½, ⅓, ⅔, ¼ and ¾ lines across the room's width and depth, simplest first", () => {
    const guides = roomGuides(lRoom);
    expect(guides.filter((g) => g.axis === "x").map((g) => [g.fraction, Math.round(g.at)])).toEqual([
      ["½", 2000],
      ["⅓", 1333],
      ["⅔", 2667],
      ["¼", 1000],
      ["¾", 3000],
    ]);
    expect(guides.filter((g) => g.axis === "y").map((g) => [g.fraction, g.at])).toEqual([
      ["½", 1500],
      ["⅓", 1000],
      ["⅔", 2000],
      ["¼", 750],
      ["¾", 2250],
    ]);
  });

  it("runs a line only where it is inside an L-shaped room", () => {
    const threeQuartersDown = roomGuides(lRoom).find((g) => g.axis === "y" && g.fraction === "¾")!;
    expect(threeQuartersDown.spans).toEqual([[0, 2000]]);
    const twoThirdsAcross = roomGuides(lRoom).find((g) => g.axis === "x" && g.fraction === "⅔")!;
    expect(twoThirdsAcross.spans).toEqual([[0, 1200]]);
  });

  it("draws a guide as one line per stretch, the first with its fraction", () => {
    const quarterDown = roomGuides(lRoom).find((g) => g.axis === "y" && g.fraction === "¼")!;
    expect(guideLines(quarterDown)).toEqual([{ a: { x: 0, y: 750 }, b: { x: 4000, y: 750 }, label: "¼" }]);
  });
});
