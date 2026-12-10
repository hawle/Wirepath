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
}

/** One catalog cable type to buy: its pieces and whole metres, with the ring hint. */
export interface CableTypeTotal {
  readonly typeId: string;
  /** Catalog name, Hungarian trade name first: "MBCu (NYM-J) 3×1.5". */
  readonly name: string;
  readonly kind: CableType["kind"];
  readonly pieces: readonly CablePiece[];
  /** The pieces' sum rounded up to whole metres. */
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

const typeOrder = (a: CableType, b: CableType) =>
  Number(a.kind !== "sheathed") - Number(b.kind !== "sheathed") ||
  a.crossSectionMm2 - b.crossSectionMm2 ||
  a.cores - b.cores ||
  compareIds(a.id, b.id);

/**
 * A piece per routed cable (each chain hop and each parallel overflow cable is a cable of its own):
 * route + box slack per box end + board slack at the board, + waste, rounded up to 0.1 m. A type's total
 * is the sum of its pieces rounded up to whole metres.
 */
export function cableSection(plan: Plan, routed: RoutedCables, settings: BomSettings): CableSection {
  const slackAt = (end: string) => (routed.boardIds.has(end) ? settings.boardSlackMm : settings.boxSlackMm);
  const pieces = routed.cables.map(({ cable, routedMm }): CablePiece => {
    const slackMm = slackAt(cable.from) + slackAt(cable.to);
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
    };
  });
  const types = plan.catalog.cableTypes
    .filter((t) => pieces.some((p) => p.typeId === t.id))
    .sort(typeOrder)
    .map((type): CableTypeTotal => {
      const ofType = pieces.filter((p) => p.typeId === type.id);
      // Sum in whole 100 mm, so 0.1 m pieces add up exactly.
      const metres = Math.ceil(ofType.reduce((s, p) => s + p.lengthMm / 100, 0) / 10);
      return {
        typeId: type.id,
        name: type.name,
        kind: type.kind,
        pieces: ofType,
        metres,
        ...buy(metres, type.soldLengthM),
      };
    });
  return { pieces, types, totalM: types.reduce((s, t) => s + t.metres, 0) };
}
