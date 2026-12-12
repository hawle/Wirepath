import { bom, createMemoryFolder, createProjectFromSample, Plan } from "@wirepath/engine";
import { render, screen, within } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import sampleM5 from "../../../engine/test/fixtures/m5/sample-plan.json?raw";
import { routingStore } from "../routing/routingStore.ts";
import { sessionStore } from "../session/store.ts";
import { resetLayout } from "../workbench/layoutStore.ts";
import { BomPage } from "./BomPage.tsx";

/* The BOM's Boxes and devices section (#266): box rows, device rows, the totals cell and the rail. */

let sample: Awaited<ReturnType<typeof createProjectFromSample>>;
const routed = Plan.parse(JSON.parse(sampleM5));
beforeAll(async () => {
  sample = await createProjectFromSample(createMemoryFolder());
});

const state = () => sessionStore.getState();
beforeEach(() => {
  resetLayout();
  routingStore.getState().clearPick();
  state().closeProject();
  state().openProject(sample);
  state().commitPlan(routed);
});

describe("the Boxes and devices section", () => {
  it("lists the boxes by kind, the sample house's counts, and the Boxes total", () => {
    render(<BomPage />);
    const section = screen.getByRole("region", { name: "Boxes and devices" });
    const boxes = within(section).getByRole("table", { name: "Boxes" });
    const counts = Object.fromEntries(bom(routed).devices.boxes.map((b) => [b.kind, b.count]));
    expect(within(boxes).getByRole("row", { name: "Room junction box" })).toHaveTextContent(
      `× ${counts["room-junction"]}`,
    );
    expect(within(boxes).getByRole("row", { name: "Deep box" })).toHaveTextContent(`× ${counts.deep}`);
    expect(within(boxes).getByRole("row", { name: "Connection box" })).toHaveTextContent(
      `× ${counts.connection}`,
    );
    expect(screen.getAllByText(String(bom(routed).devices.totalBoxes)).length).toBeGreaterThan(0);
  });

  it("lists the frames by positions, apart from the inserts", () => {
    render(<BomPage />);
    const frames = screen.getByRole("table", { name: "Frames" });
    const one = bom(routed).devices.frames.find((f) => f.positions === 1 && !f.ip44)!;
    expect(within(frames).getByRole("row", { name: "Frame, 1 position" })).toHaveTextContent(
      `× ${one.count}`,
    );
  });

  it("names sockets by gangs, switches by kind, light outlets and IP44 rows", () => {
    render(<BomPage />);
    const devices = screen.getByRole("table", { name: "Devices" });
    expect(within(devices).getByRole("row", { name: "Socket, 1-gang" })).toBeInTheDocument();
    expect(within(devices).getByRole("row", { name: "Switch, 1-gang" })).toBeInTheDocument();
    expect(within(devices).getByRole("row", { name: "Two-way switch" })).toHaveTextContent("× 2");
    expect(within(devices).getByRole("row", { name: "Light outlet" })).toBeInTheDocument();
    expect(within(devices).getByRole("row", { name: "Light outlet, IP44" })).toBeInTheDocument();
  });

  it("names the middle switch of a three-switch output an Intermediate switch", () => {
    // A third switch on the two-way output (device-7, device-16), between them in traveler order.
    const middle = { ...routed.devices.find((d) => d.id === "device-7")!, id: "device-7a" };
    state().commitPlan({
      ...routed,
      devices: [...routed.devices, middle],
      switchedOutputs: routed.switchedOutputs.map((o) =>
        o.switches.length === 2 ? { ...o, switches: [...o.switches, { deviceId: middle.id, gang: 1 }] } : o,
      ),
    });
    render(<BomPage />);
    const devices = screen.getByRole("table", { name: "Devices" });
    expect(within(devices).getByRole("row", { name: "Intermediate switch" })).toHaveTextContent("× 1");
    expect(within(devices).getByRole("row", { name: "Two-way switch" })).toHaveTextContent("× 2");
  });
});
