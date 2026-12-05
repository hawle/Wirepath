import { createMemoryFolder, createProjectFromSample } from "@wirepath/engine";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { sessionStore } from "../session/store.ts";
import { StartScreen } from "../start/StartScreen.tsx";
import { Inspector } from "./Inspector.tsx";
import { TopBar } from "./TopBar.tsx";

// Hover help is the shadcn Tooltip. A native `title` attribute or an SVG <title> must not come back.
const nativeTitles = () => document.body.querySelectorAll("[title], title");

let sample: Awaited<ReturnType<typeof createProjectFromSample>>;
beforeAll(async () => {
  sample = await createProjectFromSample(createMemoryFolder());
});
beforeEach(() => sessionStore.getState().closeProject());

describe("no native title attributes", () => {
  it("the start screen has none", () => {
    render(<StartScreen />);
    expect(nativeTitles()).toHaveLength(0);
  });

  it("the top bar has none, closed or with its project menu open", async () => {
    sessionStore.getState().openProject(sample);
    render(<TopBar />);
    expect(nativeTitles()).toHaveLength(0);
    await userEvent.click(screen.getByRole("button", { name: /Sample house/ }));
    await screen.findByRole("menuitemradio", { name: "mm" });
    expect(nativeTitles()).toHaveLength(0);
  });

  it("the Inspector has none, with nothing selected and with a Wall face selected", () => {
    sessionStore.getState().openProject(sample);
    render(<Inspector />);
    expect(nativeTitles()).toHaveLength(0);
    act(() => sessionStore.getState().select([{ kind: "face", id: sample.plan.wallFaces[0]!.id }]));
    expect(nativeTitles()).toHaveLength(0);
  });
});
