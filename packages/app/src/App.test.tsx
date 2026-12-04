import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App.tsx";
import { sessionStore } from "./session/store.ts";

beforeEach(() => {
  sessionStore.getState().closeProject();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(
        private callback: (entries: { contentRect: { width: number; height: number } }[]) => void,
      ) {}
      observe() {
        this.callback([{ contentRect: { width: 1000, height: 800 } }]);
      }
      disconnect() {}
    },
  );
});

describe("the app", () => {
  it("starts on the start screen", () => {
    render(<App />);
    expect(screen.getByRole("button", { name: "New project" })).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Tools" })).not.toBeInTheDocument();
  });

  it("opens the Workbench on the sample house, with its faces, rooms and chrome", async () => {
    const { container } = render(<App />);
    await userEvent.click(screen.getByRole("button", { name: "New project" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "From the sample house" }));
    expect(await screen.findByRole("navigation", { name: "Tools" })).toBeInTheDocument();
    expect(screen.getByRole("complementary", { name: "Inspector" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Ground floor plan" })).toBeInTheDocument();
    expect(container.querySelectorAll("[data-face]")).toHaveLength(34);
    expect(screen.getByText("Living")).toBeInTheDocument();
    expect(screen.getByRole("contentinfo")).toHaveTextContent("Click anything on the plan");
  });

  it("opens an empty canvas for an empty project", async () => {
    const { container } = render(<App />);
    await userEvent.click(screen.getByRole("button", { name: "New project" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Empty" }));
    expect(await screen.findByRole("img", { name: "Ground floor plan" })).toBeInTheDocument();
    expect(container.querySelector("[data-face]")).toBeNull();
    expect(container.querySelector("[data-room]")).toBeNull();
  });

  it("opens the shortcut sheet with ? and lists the keys of the tool rail", async () => {
    render(<App />);
    await userEvent.click(screen.getByRole("button", { name: "New project" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Empty" }));
    await screen.findByRole("navigation", { name: "Tools" });
    await userEvent.keyboard("?");
    const sheet = await screen.findByRole("dialog", { name: "Keyboard shortcuts" });
    const floorTools = within(sheet).getByRole("region", { name: "Floor tools" });
    expect(
      within(floorTools).getByText("Wall face, again to switch pair / single").closest("li"),
    ).toHaveTextContent("W");
    await userEvent.keyboard("{Escape}");
    // The dialog unmounts once its exit animation has ended, a frame later.
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Keyboard shortcuts" })).not.toBeInTheDocument(),
    );
  });

  it("arms a tool from its key, and shows the tool in the inspector and the status bar", async () => {
    render(<App />);
    await userEvent.click(screen.getByRole("button", { name: "New project" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Empty" }));
    await screen.findByRole("navigation", { name: "Tools" });
    await userEvent.keyboard("w");
    expect(screen.getByRole("button", { name: "Wall face" })).toHaveAttribute("aria-pressed", "true");
    expect(
      within(screen.getByRole("complementary")).getByRole("heading", { name: "Wall face" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("contentinfo")).toHaveTextContent("Wall pair: click twice for one face");
  });

  it("goes back to the start screen when the project is closed", async () => {
    render(<App />);
    await userEvent.click(screen.getByRole("button", { name: "New project" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Empty" }));
    await userEvent.click(await screen.findByRole("button", { name: /Untitled project/ }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Close project" }));
    expect(screen.getByRole("button", { name: "New project" })).toBeInTheDocument();
  });
});
