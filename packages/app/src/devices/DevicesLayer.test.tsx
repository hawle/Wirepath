import { createMemoryFolder, createProjectFromSample, type Project } from "@wirepath/engine";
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
