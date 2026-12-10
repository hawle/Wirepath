import { conductors } from "../conductors.ts";
import type { Conductor, ConductorColour } from "../derived.ts";
import { compareIds } from "../ids.ts";
import type { BomSettings, CableKind, CableType, Plan } from "../schema.ts";
import type { RoutedCables } from "./routed.ts";

/** One cable piece to cut: a routed cable with its slack and waste. */
export interface CablePiece {
  readonly cableId: string;
  readonly circuitId: string;
  readonly kind: CableKind;
  /** Box or Device id at each end. */
  readonly from: string;
  readonly to: string;
  readonly typeId: string;
  /** The saved route's length, Device stubs included (they get no extra). */
  readonly routedMm: number;
  /** Box slack per box end (Room junction boxes included) and board slack at the board end. */
  readonly slackMm: number;
  /** Cable waste on top of route + slack. */
  readonly wasteMm: number;
  /** Route + slack + waste, rounded up to 0.1 m (whole 100 mm), so a cut piece is never short. */
  readonly lengthMm: number;
  /** Its Conductors with their colours, Spare cores included. */
  readonly conductors: readonly Conductor[];
}

/**
 * One cable type to buy: its pieces and whole metres, with the ring hint. A Sheathed type is one
 * row; a Single cores type is one row per colour (a Cross-section and colour: "MCu 1.5 blue").
 */
export interface CableTypeTotal {
  /** Unique in the section: the type id, and for Single cores `<type id>:<colour>`. */
  readonly id: string;
  readonly typeId: string;
  /** Catalog name, Hungarian trade name first: "MBCu (NYM-J) 3×1.5"; Single cores "MCu 1.5 blue". */
  readonly name: string;
  readonly kind: CableType["kind"];
  /** The wire colour of a Single cores row; absent on a Sheathed one. */
  readonly colour?: ConductorColour;
  /** The pieces with a wire of this row (a Sheathed row: every piece of the type). */
  readonly pieces: readonly CablePiece[];
  /** Sheathed: the pieces' sum; Single cores: each piece times its wires of this colour; to whole metres. */
  readonly metres: number;
  /** The ring hint: `rings × soldLengthM m ring + cutM m cut`. */
  readonly soldLengthM: number;
  readonly rings: number;
  readonly cutM: number;
}

/** The BOM's Cable section. */
export interface CableSection {
  /** Every piece, in BOM order (Circuit in board order, cable kind, id). */
  readonly pieces: readonly CablePiece[];
  /** One row per type: Sheathed first, then by Cross-section and cores. */
  readonly types: readonly CableTypeTotal[];
  /** Metres to buy over all types (the totals cell and the contents rail). */
  readonly totalM: number;
}

/** Whole metres to buy, as rings of the sold length and a cut of the rest. */
function buy(metres: number, soldLengthM: number) {
  const rings = Math.floor(metres / soldLengthM);
  return { soldLengthM, rings, cutM: metres - rings * soldLengthM };
}

export const typeOrder = (a: CableType, b: CableType) =>
  Number(a.kind !== "sheathed") - Number(b.kind !== "sheathed") ||
  a.crossSectionMm2 - b.crossSectionMm2 ||
  a.cores - b.cores ||
  compareIds(a.id, b.id);

/** Rows of Single cores go brown, blue, green-yellow, black, grey. */
const COLOUR_ORDER: readonly ConductorColour[] = ["brown", "blue", "green-yellow", "black", "grey"];

/** "MCu (H07V-U) 1.5" is bought as "MCu 1.5": the trade name without its standard. */
const shortName = (name: string) => name.replace(/\s*\([^)]*\)/, "");

/** A cable's slack: box slack at each box end, board slack at the board end. */
export function cableSlackMm(
  cable: { readonly from: string; readonly to: string },
  boardIds: ReadonlySet<string>,
  settings: BomSettings,
): number {
  const slackAt = (end: string) => (boardIds.has(end) ? settings.boardSlackMm : settings.boxSlackMm);
  return slackAt(cable.from) + slackAt(cable.to);
}

/**
 * A piece per routed cable (each chain hop and each parallel overflow cable is a cable of its own):
 * route + box slack per box end + board slack at the board, + waste, rounded up to 0.1 m. A type's total
 * is the sum of its pieces rounded up to whole metres.
 */
export function cableSection(plan: Plan, routed: RoutedCables, settings: BomSettings): CableSection {
  const all = conductors(plan);
  const pieces = routed.cables.map(({ cable, routedMm }): CablePiece => {
    const slackMm = cableSlackMm(cable, routed.boardIds, settings);
    const wasteMm = ((routedMm + slackMm) * settings.cableWastePercent) / 100;
    return {
      cableId: cable.id,
      circuitId: cable.circuitId,
      kind: cable.kind,
      from: cable.from,
      to: cable.to,
      typeId: cable.type,
      routedMm,
      slackMm,
      wasteMm,
      // Up to the next 100 mm; the epsilon keeps an exact 4000.0000001 (float sums) at 4000.
      lengthMm: Math.ceil((routedMm + slackMm + wasteMm) / 100 - 1e-6) * 100,
      conductors: all.get(cable.id) ?? [],
    };
  });
  // Sum in whole 100 mm, so 0.1 m pieces add up exactly.
  const row = (
    type: CableType,
    ofRow: readonly CablePiece[],
    wires: (p: CablePiece) => number,
    colour?: ConductorColour,
  ): CableTypeTotal => {
    const metres = Math.ceil(ofRow.reduce((s, p) => s + (p.lengthMm / 100) * wires(p), 0) / 10);
    return {
      id: colour === undefined ? type.id : `${type.id}:${colour}`,
      typeId: type.id,
      name: colour === undefined ? type.name : `${shortName(type.name)} ${colour}`,
      kind: type.kind,
      ...(colour === undefined ? {} : { colour }),
      pieces: ofRow,
      metres,
      ...buy(metres, type.soldLengthM),
    };
  };
  const types = plan.catalog.cableTypes
    .filter((t) => pieces.some((p) => p.typeId === t.id))
    .sort(typeOrder)
    .flatMap((type): CableTypeTotal[] => {
      const ofType = pieces.filter((p) => p.typeId === type.id);
      if (type.kind === "sheathed") return [row(type, ofType, () => 1)];
      const wiresOf = (p: CablePiece, colour: ConductorColour) =>
        p.conductors.filter((c) => c.colour === colour).length;
      return COLOUR_ORDER.filter((colour) => ofType.some((p) => wiresOf(p, colour) > 0)).map((colour) =>
        row(
          type,
          ofType.filter((p) => wiresOf(p, colour) > 0),
          (p) => wiresOf(p, colour),
          colour,
        ),
      );
    });
  return { pieces, types, totalM: types.reduce((s, t) => s + t.metres, 0) };
}
