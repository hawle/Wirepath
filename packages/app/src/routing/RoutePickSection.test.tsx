import {
  applyEdit,
  buildRoutingInput,
  createMemoryFolder,
  createProjectFromSample,
  route,
  type Plan,
  type Project,
  type RoutingResult,
} from "@wirepath/engine";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { sessionStore } from "../session/store.ts";
import { Inspector } from "../workbench/Inspector.tsx";
import { routingStore } from "./routingStore.ts";

/** The sample house, routed. */
let sample: Project;
let routed: Plan;
let result: RoutingResult;
beforeAll(async () => {
  sample = await createProjectFromSample(createMemoryFolder());
  result = route(buildRoutingInput(sample.plan));
  routed = applyEdit(sample.plan, { type: "setRoutes", routes: result.routes, segments: result.segments });
}, 20_000);

const state = () => sessionStore.getState();
const routing = () => routingStore.getState();

beforeEach(() => {
  state().closeProject();
  state().openProject(sample);
  state().commitPlan(routed);
  routingStore.setState({ routesOn: true, result, resultPlan: routed, running: false });
  routing().clearPick();
});

const panel = () => screen.getByRole("region", { name: /run|Drill point|Crossing|Room junction box/ });
const rows = () => within(panel()).getAllByRole("button", { name: /→/ });
const cable = (id: string) => routed.cables.find((c) => c.id === id)!;
const label = (circuitId: string) => routed.circuits.find((c) => c.id === circuitId)!.label;

/** A run of an attic Segment, 1940 mm long (a pick keeps its own ends, as the views found them). */
function atticRun() {
  const segment = routed.segments.find((s) => s.kind === "attic")!;
  const cableId = routed.routes.find((r) => r.id === segment.routeId)!.cableId;
  const a = segment.path[0]!;
  return { segment, cableId, a, b: { ...a, x: a.x + 1940 } };
}

describe("the Inspector for a picked run, Drill point, Crossing or box", () => {
  it("heads a run with its kind, length and cable count, one row per cable", () => {
    const { segment, cableId, a, b } = atticRun();
    act(() => routing().pick({ kind: "run", segmentId: segment.id, a, b, cableIds: [cableId] }));
    render(<Inspector />);
    expect(screen.getByRole("heading", { name: "Attic run" })).toBeInTheDocument();
    expect(panel()).toHaveTextContent("1.9 m · 1 cable here");
    const [row] = rows();
    const c = cable(cableId);
    expect(rows()).toHaveLength(1);
    expect(row).toHaveTextContent(label(c.circuitId));
    expect(row).toHaveTextContent(/Feeder|Hub link|Chain|Switch cable|Direct connection/);
    expect(row).toHaveTextContent(/\d\.\d m/);
  });

  it("names a wall-zone run by its Segment's kind", () => {
    const segment = routed.segments.find((s) => s.kind === "wall-zone")!;
    const cableId = routed.routes.find((r) => r.id === segment.routeId)!.cableId;
    const [a, b] = [segment.path[0]!, segment.path[1]!];
    act(() => routing().pick({ kind: "run", segmentId: segment.id, a, b, cableIds: [cableId] }));
    render(<Inspector />);
    expect(screen.getByRole("heading", { name: "Wall-zone run" })).toBeInTheDocument();
  });

  it("lists a Drill point's cables, with their ends", () => {
    const drill = result.drillPoints.find((d) => d.cableIds.length >= 3)!;
    act(() => routing().pick({ kind: "drill", id: drill.id }));
    render(<Inspector />);
    expect(screen.getByRole("heading", { name: "Drill point" })).toBeInTheDocument();
    expect(panel()).toHaveTextContent(`through the ceiling · ${drill.cableIds.length} cables here`);
    expect(rows()).toHaveLength(drill.cableIds.length);
    const feeder = drill.cableIds.map(cable).find((c) => c.kind === "feeder")!;
    const feederRow = rows().find((r) => r.textContent!.includes("Feeder"))!;
    expect(feederRow).toHaveTextContent(label(feeder.circuitId));
    expect(feederRow).toHaveTextContent(/Main board → .+ box/);
  });

  it("lists a Crossing's cables", () => {
    const crossing = result.crossings[0]!;
    act(() => routing().pick({ kind: "crossing", id: crossing.id }));
    render(<Inspector />);
    expect(screen.getByRole("heading", { name: "Crossing" })).toBeInTheDocument();
    expect(panel()).toHaveTextContent(
      `${(crossing.lengthMm / 1000).toFixed(1)} m through an Avoid area · ${crossing.cableIds.length === 1 ? "1 cable" : `${crossing.cableIds.length} cables`} here`,
    );
    expect(rows()).toHaveLength(crossing.cableIds.length);
  });

  it("lists the cables that meet at a box", () => {
    const box = routed.boxes[0]!;
    const meeting = routed.cables.filter((c) => c.from === box.id || c.to === box.id);
    act(() => routing().pick({ kind: "box", id: box.id }));
    render(<Inspector />);
    expect(screen.getByRole("heading", { name: "Room junction box" })).toBeInTheDocument();
    const room = routed.spaces.find((s) => s.id === box.spaceId)!.name;
    expect(panel()).toHaveTextContent(`${room} · ${meeting.length} cables here`);
    expect(rows()).toHaveLength(meeting.length);
  });

  it("isolates a cable when its row is clicked, and lights the one under the pointer", async () => {
    const drill = result.drillPoints.find((d) => d.cableIds.length >= 3)!;
    act(() => routing().pick({ kind: "drill", id: drill.id }));
    render(<Inspector />);
    const [first, second] = rows();
    await userEvent.click(first!);
    expect(routing().isolatedCable).toBe(drill.cableIds[0]);
    expect(first).toHaveAttribute("aria-pressed", "true");
    await userEvent.hover(second!);
    expect(routing().hoverCable).toBe(drill.cableIds[1]);
    await userEvent.unhover(second!);
    expect(routing().hoverCable).toBeNull();
    await userEvent.click(first!);
    expect(routing().isolatedCable).toBeNull();
  });

  it("Back ends the pick and shows the normal Inspector again", async () => {
    const drill = result.drillPoints[0]!;
    act(() => routing().pick({ kind: "drill", id: drill.id }));
    render(<Inspector />);
    await userEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(routing().picked).toBeNull();
    expect(screen.getByRole("region", { name: "Select" })).toBeInTheDocument();
  });
});
