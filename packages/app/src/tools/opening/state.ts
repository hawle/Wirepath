import type { Plan } from "@wirepath/engine";
import { createStore } from "zustand";
import type { SnapResult } from "../../canvas/snapping.ts";

export type Hinge = "left" | "right" | "none";
export type Swing = "face" | "partner";
export type OpeningType = Plan["catalog"]["openingTypes"][number];

/** The catalog type armed in the Opening tool, and the hinge and swing picked for it (null: the type's own). */
export interface OpeningOptions {
  readonly typeId: string;
  readonly hinge: Hinge | null;
  readonly swing: Swing | null;
  /** Arm another type; the hinge and swing go back to the type's own. */
  setType(typeId: string): void;
  setHinge(hinge: Hinge | null): void;
  setSwing(swing: Swing | null): void;
}

/** Stays across Level and tool changes: the chosen type stays armed until Esc leaves the tool. */
export const openingOptions = createStore<OpeningOptions>()((set) => ({
  typeId: "door-90",
  hinge: null,
  swing: null,
  setType: (typeId) => set({ typeId, hinge: null, swing: null }),
  setHinge: (hinge) => set({ hinge }),
  setSwing: (swing) => set({ swing }),
}));

/** The armed type of a Plan's catalog: the chosen one, else the first type. */
export function armedType(plan: Plan, typeId: string): OpeningType | undefined {
  return plan.catalog.openingTypes.find((t) => t.id === typeId) ?? plan.catalog.openingTypes[0];
}

/** The hinge and swing an Opening of `type` is placed with. A type with no hinge has no swing. */
export function effectiveHingeSwing(
  type: OpeningType,
  options: Pick<OpeningOptions, "hinge" | "swing">,
): { hinge: Hinge; swing: Swing } {
  const hinge = options.hinge ?? type.hinge;
  const own: Swing = type.hinge === "none" ? "face" : type.swing;
  return { hinge, swing: options.swing ?? own };
}

export const HINGES: readonly Hinge[] = ["left", "right", "none"];
export const nextHinge = (hinge: Hinge): Hinge => HINGES[(HINGES.indexOf(hinge) + 1) % HINGES.length]!;
export const otherSwing = (swing: Swing): Swing => (swing === "face" ? "partner" : "face");

/** What the Opening tool is showing: the pointer's face and place, and a press that may become a drag. */
export interface OpeningDraft {
  /** The face under the pointer, and where along it, in mm from its `a`. */
  readonly hover: { readonly faceId: string; readonly t: number } | null;
  /** The button is down: where it went down, along which face. Becomes a width once dragged far enough. */
  readonly press: { readonly faceId: string; readonly t0: number; readonly dragged: boolean } | null;
  /** What would be placed now: the stretch on the face, and the engine's reason if it is refused. */
  readonly ghost: {
    readonly faceId: string;
    readonly offsetMm: number;
    readonly widthMm: number;
    readonly refusal: string | null;
    /** The jamb snap that put it here, for the canvas mark; null when free. */
    readonly snap: SnapResult | null;
  } | null;
}

export const EMPTY_OPENING_DRAFT: OpeningDraft = { hover: null, press: null, ghost: null };

export const openingDraft = createStore<OpeningDraft>()(() => EMPTY_OPENING_DRAFT);
