import { createMemoryFolder, createProjectFromSample, type Project, type Warning } from "@wirepath/engine";
import { act, render, screen } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { sessionStore } from "../session/store.ts";
import { warningEntries } from "../warnings/entries.ts";
import type { WarningEntry } from "../warnings/types.ts";

// Only the engine's current rules exist, so the Warnings of the other view are fed in here.
const feed = vi.hoisted(() => ({ entries: [] as WarningEntry[] }));
vi.mock("../warnings/useWarnings.ts", () => ({ useWarningEntries: () => feed.entries }));

import { ModeToggle } from "./ModeToggle.tsx";

let sample: Project;
beforeAll(async () => {
  sample = await createProjectFromSample(createMemoryFolder());
});

const warn = (ruleId: string, objectIds: string[], severity: Warning["severity"] = "warning"): Warning => ({
  ruleId,
  severity,
  objectIds,
  message: "m",
});

beforeEach(() => {
  sessionStore.getState().closeProject();
  sessionStore.getState().openProject(sample);
  feed.entries = warningEntries(
    sample.plan,
    [
      warn("a", ["attic-area-1"]),
      warn("b", ["attic-area-2"]),
      warn("c", ["attic-area-3"], "info"),
      warn("d", ["device-1"]),
    ],
    {},
  );
});

describe("Floor / Attic toggle", () => {
  it("counts the warnings of the other view on its button", () => {
    render(<ModeToggle />);
    expect(screen.getByRole("button", { name: /Attic/ })).toHaveTextContent("2");
    expect(screen.getByRole("button", { name: /Floor/ })).not.toHaveTextContent(/\d/);
  });

  it("counts the floor's warnings on the Floor button while in Attic mode", () => {
    act(() => sessionStore.getState().setMode("attic"));
    render(<ModeToggle />);
    expect(screen.getByRole("button", { name: /Floor/ })).toHaveTextContent("1");
    expect(screen.getByRole("button", { name: /Attic/ })).not.toHaveTextContent(/\d/);
  });
});
