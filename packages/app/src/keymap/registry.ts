import type { MessageKey } from "../messages/t.ts";

/**
 * The one keymap registry. The tool rail, the `?` shortcut sheet and the global key handler
 * all read it; a later ticket adds its keys here and a handler in `useGlobalKeys`.
 */

export type Mode = "floor" | "attic";

export type ToolId =
  | "select"
  | "pan"
  | "calibrate"
  | "wallFace"
  | "rectangle"
  | "divider"
  | "room"
  | "opening"
  | "device"
  | "eave"
  | "trunk"
  | "avoid"
  | "keepOut";

export type BindingGroup = "floorTools" | "atticTools" | "drawing" | "everywhere";

export interface Binding {
  /** `tool.<id>` for tools; `<area>.<action>` otherwise. */
  readonly id: string;
  readonly group: BindingGroup;
  /** The modes the keys apply in. */
  readonly modes: readonly Mode[];
  /**
   * What triggers it: `v`, `PageUp`, `mod+z`, `mod+shift+z`, `alt+Digit2`. `mod` is Command or
   * Control. A key named `Digit…` or `Key…` is read by `KeyboardEvent.code`, because Alt+2 types
   * a symbol on a Mac. Empty for keys that only mean something inside a gesture (the gesture
   * reads them itself).
   */
  readonly chords: readonly string[];
  /** Shown instead of the chords, for keys that are not chords ("0–9 ."). */
  readonly keysLabel?: string;
  readonly label: MessageKey;
  /** Set on tool bindings: the tool the key arms. */
  readonly tool?: ToolId;
  /** Tools with the same number sit together on the rail, groups separated by a rule. */
  readonly railGroup?: number;
}

const floor = ["floor"] as const;
const attic = ["attic"] as const;
const both = ["floor", "attic"] as const;

/** A tool key. The rail names the tool `tool.<id>`; the sheet uses `sheetLabel` when the key does more. */
const tool = (
  mode: Mode,
  id: ToolId,
  chord: string,
  railGroup: number,
  sheetLabel: MessageKey = `tool.${id}`,
): Binding => ({
  id: `tool.${id}`,
  group: mode === "floor" ? "floorTools" : "atticTools",
  modes: mode === "floor" ? floor : attic,
  chords: [chord],
  label: sheetLabel,
  tool: id,
  railGroup,
});

export const BINDINGS: readonly Binding[] = [
  tool("floor", "select", "v", 0),
  tool("floor", "pan", "h", 0, "keys.pan"),
  tool("floor", "calibrate", "c", 1),
  tool("floor", "wallFace", "w", 2, "keys.wallFace"),
  tool("floor", "rectangle", "r", 2),
  tool("floor", "divider", "d", 2),
  tool("floor", "room", "m", 2),
  tool("floor", "opening", "o", 3),
  tool("floor", "device", "e", 3),

  tool("attic", "select", "v", 0),
  tool("attic", "pan", "h", 0),
  tool("attic", "eave", "e", 1),
  tool("attic", "trunk", "t", 2),
  tool("attic", "avoid", "a", 2),
  tool("attic", "keepOut", "k", 2),

  {
    id: "drawing.finish",
    group: "drawing",
    modes: both,
    chords: [],
    keysLabel: "Enter",
    label: "keys.finish",
  },
  {
    id: "drawing.removeCorner",
    group: "drawing",
    modes: both,
    chords: [],
    keysLabel: "Backspace",
    label: "keys.removeCorner",
  },
  {
    id: "drawing.type",
    group: "drawing",
    modes: both,
    chords: [],
    keysLabel: "0–9 .",
    label: "keys.typeLength",
  },
  {
    id: "drawing.snapOff",
    group: "drawing",
    modes: both,
    chords: [],
    keysLabel: "Alt",
    label: "keys.snapOff",
  },
  {
    id: "drawing.freeAngle",
    group: "drawing",
    modes: attic,
    chords: [],
    keysLabel: "Shift",
    label: "keys.freeAngle",
  },
  {
    id: "drawing.flipSwing",
    group: "drawing",
    modes: floor,
    chords: [],
    keysLabel: "F",
    label: "keys.flipSwing",
  },
  {
    id: "drawing.cycleHinge",
    group: "drawing",
    modes: floor,
    chords: [],
    keysLabel: "G",
    label: "keys.cycleHinge",
  },
  { id: "drawing.cancel", group: "drawing", modes: both, chords: ["Escape"], label: "keys.cancel" },

  { id: "history.undo", group: "everywhere", modes: both, chords: ["mod+z"], label: "keys.undo" },
  { id: "history.redo", group: "everywhere", modes: both, chords: ["mod+shift+z"], label: "keys.redo" },
  // Mac keyboards call their delete key Backspace; while drawing, the tool takes Backspace first.
  {
    id: "edit.delete",
    group: "everywhere",
    modes: both,
    chords: ["Delete", "Backspace"],
    label: "keys.delete",
  },
  { id: "level.up", group: "everywhere", modes: both, chords: ["PageUp"], label: "keys.levelUp" },
  { id: "level.down", group: "everywhere", modes: both, chords: ["PageDown"], label: "keys.levelDown" },
  { id: "view.fit", group: "everywhere", modes: both, chords: ["0"], label: "keys.fit" },
  {
    id: "view.zoomIn",
    group: "everywhere",
    modes: both,
    chords: ["+", "="],
    keysLabel: "+",
    label: "keys.zoom",
  },
  {
    id: "view.zoomOut",
    group: "everywhere",
    modes: both,
    chords: ["-"],
    keysLabel: "−",
    label: "keys.zoomOut",
  },
  { id: "project.download", group: "everywhere", modes: both, chords: ["mod+s"], label: "keys.download" },
  { id: "help.shortcuts", group: "everywhere", modes: both, chords: ["?"], label: "keys.help" },
  { id: "panel.toggle2d", group: "everywhere", modes: both, chords: ["alt+Digit2"], label: "keys.toggle2d" },
  { id: "panel.toggle3d", group: "everywhere", modes: both, chords: ["alt+Digit3"], label: "keys.toggle3d" },
];

export const bindingsInGroup = (group: BindingGroup): Binding[] => BINDINGS.filter((b) => b.group === group);

/** The tool bindings of a mode for the rail, grouped by `railGroup`. */
export function railGroups(mode: Mode): Binding[][] {
  const groups = new Map<number, Binding[]>();
  for (const b of BINDINGS) {
    if (b.tool === undefined || !b.modes.includes(mode)) continue;
    const key = b.railGroup ?? 0;
    groups.set(key, [...(groups.get(key) ?? []), b]);
  }
  return [...groups.entries()].sort(([a], [b]) => a - b).map(([, list]) => list);
}

/** The slice of a KeyboardEvent the registry reads. */
export interface KeyEventLike {
  readonly key: string;
  readonly metaKey: boolean;
  readonly ctrlKey: boolean;
  readonly shiftKey: boolean;
  readonly altKey: boolean;
  /** The physical key (`Digit2`); read only by chords that name one. */
  readonly code?: string;
}

function parseChord(chord: string) {
  const parts = chord.split("+");
  // A chord ending in "+" (zoom in) splits into an empty last part.
  const key = chord.endsWith("+") ? "+" : (parts[parts.length - 1] ?? "");
  const modifiers = new Set(chord.endsWith("+") ? parts.slice(0, -2) : parts.slice(0, -1));
  return { key, mod: modifiers.has("mod"), shift: modifiers.has("shift"), alt: modifiers.has("alt") };
}

/** A key named by its physical position (`Digit2`, `KeyF`), matched against `event.code`. */
const isCode = (key: string) => /^(Digit|Key)./.test(key);

export function matchChord(chord: string, event: KeyEventLike): boolean {
  const { key, mod, shift, alt } = parseChord(chord);
  if ((event.metaKey || event.ctrlKey) !== mod) return false;
  // Alt is the snap-off modifier while drawing, so only a chord that names it checks it.
  if (alt && !event.altKey) return false;
  if (isCode(key)) return event.code === key && event.shiftKey === shift && event.altKey === alt;
  const isLetter = /^[a-z]$/i.test(key);
  // Symbols and digits already carry Shift in `event.key`; a letter chord means exactly that letter.
  if (isLetter || shift) {
    if (event.shiftKey !== shift) return false;
  }
  return isLetter ? event.key.toLowerCase() === key.toLowerCase() : event.key === key;
}

/** The binding a key press triggers in a mode, if any. */
export function matchBinding(event: KeyEventLike, mode: Mode): Binding | undefined {
  return BINDINGS.find((b) => b.modes.includes(mode) && b.chords.some((c) => matchChord(c, event)));
}

export type Platform = "mac" | "other";

export const currentPlatform = (): Platform =>
  typeof navigator !== "undefined" && /mac|iphone|ipad/i.test(navigator.platform) ? "mac" : "other";

const NAMED: Record<string, string> = { Delete: "Del", Escape: "Esc" };

export function formatChord(chord: string, platform: Platform): string {
  const { key, mod, shift, alt } = parseChord(chord);
  const named = isCode(key) ? key.replace(/^(Digit|Key)/, "") : key;
  const name = NAMED[named] ?? (named.length === 1 ? named.toUpperCase() : named);
  if (platform === "mac") return `${mod ? "⌘" : ""}${alt ? "⌥" : ""}${shift ? "⇧" : ""}${name}`;
  return [mod ? "Ctrl" : "", alt ? "Alt" : "", shift ? "Shift" : "", name].filter(Boolean).join("+");
}

/** The keys of a binding as the rail and the sheet show them. */
export function displayKeys(binding: Binding, platform: Platform): string {
  if (binding.keysLabel !== undefined) return binding.keysLabel;
  return binding.chords.map((c) => formatChord(c, platform)).join(" / ");
}
