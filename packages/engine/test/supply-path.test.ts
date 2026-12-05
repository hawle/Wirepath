import { describe, expect, it } from "vitest";
import { buildSampleHouse } from "../scripts/sample-build.ts";
import { supplyPath, switchLinks, type Plan } from "../src/index.ts";

const plan: Plan = buildSampleHouse();
const cable = (id: string) => plan.cables.find((c) => c.id === id)!;

describe("supplyPath", () => {
  it("runs a socket's Feeder, Hub links and chain, board first", () => {
    const deviceBoxes = new Set(plan.boxes.map((b) => b.id));
    const chained = plan.cables.find((c) => c.kind === "chain-hop" && deviceBoxes.has(c.from))!;
    const ids = supplyPath(plan, chained.to);
    expect(ids.length).toBeGreaterThan(1);
    expect(cable(ids[0]!).kind).toBe("feeder");
    expect(cable(ids.at(-1)!).to).toBe(chained.to);
    // Each cable continues from the end of the one before, on one Circuit.
    for (let i = 1; i < ids.length; i++) expect(cable(ids[i]!).from).toBe(cable(ids[i - 1]!).to);
    expect(new Set(ids.map((id) => cable(id).circuitId)).size).toBe(1);
    expect(
      ids.map((id) => cable(id).kind).every((k) => ["feeder", "hub-link", "chain-hop"].includes(k)),
    ).toBe(true);
  });

  it("reaches the second device of a chain through the first", () => {
    const hop = plan.cables.find(
      (c) => c.kind === "chain-hop" && plan.cables.some((p) => p.kind === "chain-hop" && p.to === c.from),
    )!;
    const ids = supplyPath(plan, hop.to);
    const before = plan.cables.find((p) => p.kind === "chain-hop" && p.to === hop.from)!;
    // (A light's switch cables follow its own chain.)
    expect(ids.indexOf(hop.id)).toBe(ids.indexOf(before.id) + 1);
  });

  it("adds a light's switch cables after its own path", () => {
    const [key, link] = [...switchLinks(plan)].find(([, l]) => l.lightIds.length > 0)!;
    const switchId = key.split(":")[0]!;
    const lightId = link.lightIds[0]!;
    const own = supplyPath(plan, lightId);
    const switchCable = plan.cables.find((c) => c.kind === "switch-cable" && c.to === switchId)!;
    expect(own).toContain(switchCable.id);
    expect(new Set(own).size).toBe(own.length);
    // The switch's own path is what the light adds to its chain.
    const toSwitch = supplyPath(plan, switchId);
    expect(toSwitch.at(-1)).toBe(switchCable.id);
    for (const id of toSwitch) expect(own).toContain(id);
  });

  it("is one cable for a Direct connection", () => {
    const direct = plan.cables.find((c) => c.kind === "direct")!;
    expect(supplyPath(plan, direct.to)).toEqual([direct.id]);
  });

  it("is empty for the board and for an unknown id", () => {
    const boardId = plan.cables.find((c) => c.kind === "feeder")!.from;
    expect(supplyPath(plan, boardId)).toEqual([]);
    expect(supplyPath(plan, "device-none")).toEqual([]);
  });
});
