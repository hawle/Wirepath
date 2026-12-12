import {
  applyEdit,
  createMemoryFolder,
  createProjectFromSample,
  type Plan,
  type Project,
} from "@wirepath/engine";
import { act, render } from "@testing-library/react";
import { beforeAll, describe, expect, it } from "vitest";
import { sessionStore } from "../session/store.ts";
import { DevicesLayer } from "./DevicesLayer.tsx";

let project: Project;
beforeAll(async () => {
  project = await createProjectFromSample(createMemoryFolder());
});

/** The sample's wall devices on its first Level. */
const wallDevices = () =>
  project.plan.devices.filter((d) => d.mount === "wall").map((d) => ({ kind: "device" as const, id: d.id }));

function drawWithSelected(count: number) {
  const state = sessionStore.getState();
  state.closeProject();
  state.openProject(project);
  act(() => sessionStore.getState().select(wallDevices().slice(0, count)));
  const plan = sessionStore.getState().plan!;
  return render(
    <svg>
      <DevicesLayer plan={plan} levelId={plan.levels[0]!.id} scale={0.05} />
    </svg>,
  );
}

const heightLabels = (container: HTMLElement) =>
  [...container.querySelectorAll("text")].map((t) => t.textContent).filter((t) => /mm$/.test(t ?? ""));

describe("DevicesLayer: the height label of a selected wall device", () => {
  it("shows the height of the one selected wall device", () => {
    expect(wallDevices().length).toBeGreaterThan(2);
    expect(heightLabels(drawWithSelected(1).container)).toHaveLength(1);
  });

  it("shows no heights with several selected, so labels of devices side by side never run together", () => {
    expect(heightLabels(drawWithSelected(3).container)).toEqual([]);
  });
});

describe("DevicesLayer: the lights a selected switch turns on", () => {
  /** Draw `plan` (the sample, maybe with changes) with these devices selected. */
  function drawSelecting(plan: Plan, ids: readonly string[]) {
    const state = sessionStore.getState();
    state.closeProject();
    state.openProject(project);
    act(() => sessionStore.getState().select(ids.map((id) => ({ kind: "device" as const, id }))));
    return render(
      <svg>
        <DevicesLayer plan={plan} levelId={plan.levels[0]!.id} scale={0.05} />
      </svg>,
    ).container;
  }
  /** The devices drawn "linked", each with the gang number it carries ("" for none). */
  const linked = (container: HTMLElement) =>
    [...container.querySelectorAll('[data-tone="linked"]')].map((g) => {
      const id = g.getAttribute("data-device")!;
      const badge = container.querySelector(`[data-linked-gang="${id}"]`);
      return `${id}${badge === null ? "" : ` gang ${badge.textContent}`}`;
    });

  // In the sample, the Living switch (device-21, one gang) turns on the Living's ceiling light
  // (device-7) and wall light (device-25); the Kitchen light (device-6) has no switch.
  it("marks the lights of a selected one-gang switch linked, with no gang number", () => {
    expect(linked(drawSelecting(project.plan, ["device-21"]))).toEqual(["device-7", "device-25"]);
  });

  it("gives each linked light its gang number for a switch of two gangs", () => {
    let plan = applyEdit(project.plan, {
      type: "updateDevice",
      deviceId: "device-21",
      changes: { overrides: { gangs: 2 } },
    });
    plan = applyEdit(plan, { type: "setSwitchLink", deviceId: "device-21", gang: 2, lightIds: ["device-6"] });
    expect(linked(drawSelecting(plan, ["device-21"]))).toEqual([
      "device-6 gang 2",
      "device-7 gang 1",
      "device-25 gang 1",
    ]);
  });

  it("marks nothing with no switch selected", () => {
    expect(linked(drawSelecting(project.plan, []))).toEqual([]);
    expect(linked(drawSelecting(project.plan, ["device-7"]))).toEqual([]);
  });
});
