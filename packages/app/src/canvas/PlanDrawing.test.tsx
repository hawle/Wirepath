import { createMemoryFolder, createProjectFromSample, type Plan } from "@wirepath/engine";
import { render } from "@testing-library/react";
import { beforeAll, describe, expect, it } from "vitest";
import { PlanDrawing } from "./PlanDrawing.tsx";

let sample: Plan;
beforeAll(async () => {
  sample = (await createProjectFromSample(createMemoryFolder())).plan;
});

const draw = (plan: Plan, mode: "floor" | "attic" = "floor", scale = 0.05) =>
  render(
    <svg>
      <PlanDrawing plan={plan} levelId="level-1" mode={mode} scale={scale} />
    </svg>,
  );

const faceIds = (container: HTMLElement) =>
  [...container.querySelectorAll("[data-face]")].map((el) => el.getAttribute("data-face"));

describe("PlanDrawing: the Outdoor area", () => {
  it("is hatched once the building closes, and not before", () => {
    expect(draw(sample).container.querySelector("[data-outdoor]")).not.toBeNull();
    const open: Plan = { ...sample, spaces: sample.spaces.filter((s) => s.kind === "outdoor") };
    expect(draw(open).container.querySelector("[data-outdoor]")).toBeNull();
  });
});

describe("PlanDrawing", () => {
  it("draws every Wall face of the Level", () => {
    const { container } = draw(sample);
    expect(faceIds(container)).toEqual(sample.wallFaces.map((f) => f.id));
  });

  it("draws a face from its a to its b", () => {
    const { container } = draw(sample);
    const line = container.querySelector('[data-face="wall-face-1"]')!;
    expect(line.getAttribute("x1")).toBe("0");
    expect(line.getAttribute("y1")).toBe("0");
    expect(line.getAttribute("x2")).toBe("14700");
    expect(line.getAttribute("y2")).toBe("0");
  });

  it("leaves out the faces of other Levels", () => {
    const other = {
      ...sample,
      wallFaces: sample.wallFaces.map((f, i) => (i === 0 ? { ...f, levelId: "level-2" } : f)),
    };
    expect(faceIds(draw(other).container)).not.toContain("wall-face-1");
  });

  it("names every room with its area in square metres", () => {
    const { getByText } = draw(sample);
    expect(getByText("Kitchen and dining")).toBeInTheDocument();
    expect(getByText("17.9 m²")).toBeInTheDocument(); // 3.2 m x 5.6 m
    expect(getByText("Bedroom 1")).toBeInTheDocument();
  });

  it("does not draw the Outdoor area as a room", () => {
    const { queryByText } = draw(sample);
    expect(queryByText("Outdoor")).not.toBeInTheDocument();
  });

  it("draws the band of a Wall between its two faces", () => {
    const faces = [
      { id: "wall-face-90", levelId: "level-1", a: { x: 0, y: 0 }, b: { x: 4000, y: 0 } },
      { id: "wall-face-91", levelId: "level-1", a: { x: 0, y: 300 }, b: { x: 4000, y: 300 } },
    ];
    const withWall: Plan = {
      ...sample,
      wallFaces: [...sample.wallFaces, ...faces],
      walls: [
        {
          id: "wall:wall-face-90+wall-face-91",
          faceIds: ["wall-face-90", "wall-face-91"],
          spans: [
            { fromMm: 0, toMm: 4000 },
            { fromMm: 0, toMm: 4000 },
          ],
          thicknessMm: 300,
          heightMm: 2700,
          material: "",
          pinned: true,
        },
      ],
    };
    const { container } = draw(withWall);
    const bands = container.querySelectorAll("[data-wall]");
    expect(bands).toHaveLength(1);
    expect(bands[0]!.getAttribute("points")).toBe("0,0 4000,0 4000,300 0,300");
  });

  it("draws Room dividers", () => {
    const withDivider: Plan = {
      ...sample,
      roomDividers: [
        {
          id: "room-divider-1",
          levelId: "level-1",
          polyline: [
            { x: 0, y: 0 },
            { x: 100, y: 0 },
            { x: 100, y: 100 },
          ],
        },
      ],
    };
    const { container } = draw(withDivider);
    expect(container.querySelector('[data-divider="room-divider-1"]')!.getAttribute("points")).toBe(
      "0,0 100,0 100,100",
    );
  });

  it("draws a room with a hole as one outline and one cut-out", () => {
    const room = sample.spaces.find((s) => s.kind === "room")!;
    const holed: Plan = {
      ...sample,
      spaces: sample.spaces.map((s) =>
        s.id === room.id && s.kind === "room"
          ? {
              ...s,
              polygon: {
                ...s.polygon,
                holes: [
                  [
                    { x: 500, y: 500 },
                    { x: 900, y: 500 },
                    { x: 900, y: 900 },
                  ],
                ],
              },
            }
          : s,
      ),
    };
    const { container } = draw(holed);
    const fill = container.querySelector(`[data-room="${room.id}"]`)!;
    expect(fill.getAttribute("d")!.match(/M/g)).toHaveLength(2);
    expect(fill.getAttribute("fill-rule")).toBe("evenodd");
  });

  describe("attic mode", () => {
    it("shows the faces but no rooms", () => {
      const { container, queryByText } = draw(sample, "attic");
      expect(faceIds(container)).toHaveLength(sample.wallFaces.length);
      expect(container.querySelector("[data-room]")).toBeNull();
      expect(queryByText("Kitchen and dining")).not.toBeInTheDocument();
    });

    it("marks the Eave faces of the roof", () => {
      const { container } = draw(sample, "attic");
      const eaves = [...container.querySelectorAll('[data-eave="true"]')].map((el) =>
        el.getAttribute("data-face"),
      );
      expect(eaves).toEqual(["wall-face-1", "wall-face-5"]);
    });
  });

  it("keeps label text a constant size on screen whatever the zoom", () => {
    const small = draw(sample, "floor", 0.05).getByText("Kitchen and dining");
    const big = draw(sample, "floor", 0.2).getAllByText("Kitchen and dining")[1]!;
    expect(parseFloat(small.getAttribute("font-size")!) * 0.05).toBeCloseTo(
      parseFloat(big.getAttribute("font-size")!) * 0.2,
    );
  });
});
