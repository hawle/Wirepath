import { describe, expect, it } from "vitest";
import {
  BINDINGS,
  bindingsInGroup,
  displayKeys,
  formatChord,
  matchChord,
  matchBinding,
  railGroups,
  type KeyEventLike,
} from "./registry.ts";

const press = (key: string, extra: Partial<KeyEventLike> = {}): KeyEventLike => ({
  key,
  metaKey: false,
  ctrlKey: false,
  shiftKey: false,
  altKey: false,
  ...extra,
});

describe("matchChord", () => {
  it("reads an Alt+digit chord by the key's code, whatever symbol it types", () => {
    expect(matchChord("alt+Digit2", press("™", { altKey: true, code: "Digit2" }))).toBe(true);
    expect(matchChord("alt+Digit2", press("2", { altKey: true, code: "Digit2" }))).toBe(true);
    expect(matchChord("alt+Digit2", press("2", { code: "Digit2" }))).toBe(false);
    expect(matchChord("alt+Digit2", press("€", { altKey: true, code: "Digit3" }))).toBe(false);
  });

  it("shows an Alt chord as ⌥2 on a Mac and Alt+2 elsewhere", () => {
    expect(formatChord("alt+Digit2", "mac")).toBe("⌥2");
    expect(formatChord("alt+Digit3", "other")).toBe("Alt+3");
  });

  it("matches a plain letter in either case, but not with Shift or a modifier", () => {
    expect(matchChord("v", press("v"))).toBe(true);
    expect(matchChord("v", press("V"))).toBe(true); // Caps Lock
    expect(matchChord("v", press("V", { shiftKey: true }))).toBe(false);
    expect(matchChord("v", press("v", { metaKey: true }))).toBe(false);
    expect(matchChord("v", press("c"))).toBe(false);
  });

  it("reads mod as Command or Control", () => {
    expect(matchChord("mod+z", press("z", { metaKey: true }))).toBe(true);
    expect(matchChord("mod+z", press("z", { ctrlKey: true }))).toBe(true);
    expect(matchChord("mod+z", press("z"))).toBe(false);
    expect(matchChord("mod+z", press("Z", { metaKey: true, shiftKey: true }))).toBe(false);
  });

  it("needs Shift for a chord that names it", () => {
    expect(matchChord("mod+shift+z", press("Z", { metaKey: true, shiftKey: true }))).toBe(true);
    expect(matchChord("mod+shift+z", press("z", { metaKey: true }))).toBe(false);
  });

  it("matches symbols whatever Shift does to them", () => {
    expect(matchChord("?", press("?", { shiftKey: true }))).toBe(true);
    expect(matchChord("+", press("+", { shiftKey: true }))).toBe(true);
    expect(matchChord("0", press("0"))).toBe(true);
  });

  it("matches named keys", () => {
    expect(matchChord("PageUp", press("PageUp"))).toBe(true);
    expect(matchChord("Escape", press("Escape"))).toBe(true);
  });
});

describe("registry", () => {
  it("has no two bindings with the same chord in one mode", () => {
    for (const mode of ["floor", "attic"] as const) {
      const seen = new Map<string, string>();
      for (const b of BINDINGS.filter((x) => x.modes.includes(mode))) {
        for (const chord of b.chords) {
          const key = chord.toLowerCase();
          expect(seen.get(key), `${chord} in ${mode}: ${b.id} and ${seen.get(key)}`).toBeUndefined();
          seen.set(key, b.id);
        }
      }
    }
  });

  it("gives every tool its key in its own mode", () => {
    expect(matchBinding(press("e"), "floor")?.tool).toBe("device");
    expect(matchBinding(press("e"), "attic")?.tool).toBe("eave");
    expect(matchBinding(press("w"), "floor")?.tool).toBe("wallFace");
    expect(matchBinding(press("w"), "attic")).toBeUndefined();
    expect(matchBinding(press("t"), "attic")?.tool).toBe("trunk");
    expect(matchBinding(press("t"), "floor")).toBeUndefined();
  });

  it("finds the everywhere keys in both modes", () => {
    for (const mode of ["floor", "attic"] as const) {
      expect(matchBinding(press("z", { metaKey: true }), mode)?.id).toBe("history.undo");
      expect(matchBinding(press("0"), mode)?.id).toBe("view.fit");
      expect(matchBinding(press("?", { shiftKey: true }), mode)?.id).toBe("help.shortcuts");
    }
  });

  it("lists the rail tools in groups, per mode", () => {
    const names = (mode: "floor" | "attic") => railGroups(mode).map((g) => g.map((b) => b.tool));
    expect(names("floor")).toEqual([
      ["select", "pan"],
      ["calibrate"],
      ["wallFace", "rectangle", "divider", "room"],
      ["opening", "device", "box"],
    ]);
    expect(names("attic")).toEqual([["select", "pan"], ["eave"], ["trunk", "avoid", "keepOut"]]);
  });

  it("shows keys the way a person reads them", () => {
    expect(formatChord("v", "mac")).toBe("V");
    expect(formatChord("mod+z", "mac")).toBe("⌘Z");
    expect(formatChord("mod+shift+z", "mac")).toBe("⌘⇧Z");
    expect(formatChord("mod+shift+z", "other")).toBe("Ctrl+Shift+Z");
    expect(formatChord("Delete", "mac")).toBe("Del");
    const undo = BINDINGS.find((b) => b.id === "history.undo")!;
    expect(displayKeys(undo, "mac")).toBe("⌘Z");
  });

  it("puts every binding in a sheet group", () => {
    const inGroups = (["floorTools", "atticTools", "drawing", "everywhere"] as const).flatMap(
      bindingsInGroup,
    );
    expect(inGroups).toHaveLength(BINDINGS.length);
  });
});
