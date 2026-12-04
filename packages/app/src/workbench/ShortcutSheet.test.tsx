import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { BINDINGS, bindingsInGroup, currentPlatform, displayKeys } from "../keymap/registry.ts";
import { t } from "../messages/t.ts";
import { sessionStore } from "../session/store.ts";
import { ShortcutSheet } from "./ShortcutSheet.tsx";

const state = () => sessionStore.getState();
beforeEach(() => {
  state().closeProject();
});

describe("shortcut sheet", () => {
  it("is not there until it is opened", () => {
    render(<ShortcutSheet />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("lists every key of the registry under its group", () => {
    render(<ShortcutSheet />);
    act(() => state().setShortcutsOpen(true));
    const dialog = screen.getByRole("dialog", { name: "Keyboard shortcuts" });
    const groups = [
      ["Floor tools", "floorTools"],
      ["Attic tools", "atticTools"],
      ["While drawing", "drawing"],
      ["Everywhere", "everywhere"],
    ] as const;
    let listed = 0;
    for (const [title, group] of groups) {
      const section = within(dialog).getByRole("region", { name: title });
      for (const binding of bindingsInGroup(group)) {
        const row = within(section).getByText(t(binding.label)).closest("li")!;
        expect(row).toHaveTextContent(displayKeys(binding, currentPlatform()));
        listed++;
      }
    }
    expect(listed).toBe(BINDINGS.length);
  });

  it("closes with the Close button", async () => {
    render(<ShortcutSheet />);
    act(() => state().setShortcutsOpen(true));
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(state().shortcutsOpen).toBe(false);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("closes when the backdrop is clicked, but not when the sheet itself is", async () => {
    render(<ShortcutSheet />);
    act(() => state().setShortcutsOpen(true));
    await userEvent.click(screen.getByRole("dialog"));
    expect(state().shortcutsOpen).toBe(true);
    await userEvent.click(document.querySelector("[data-slot=dialog-overlay]")!);
    expect(state().shortcutsOpen).toBe(false);
  });
});
