import { deriveId } from "../derived-ids.ts";
import { compareIds } from "../ids.ts";
import type { BomSettings, ConduitDuty, ConduitType, Plan } from "../schema.ts";
import type { Segment, SegmentKind } from "./segments.ts";

/*
 * Conduit (PRD #256 stories 28–30; docs/reference/conduit-fill.md, docs/research/mu-conduit-sizes.md):
 * per Segment the smallest catalog Conduit of its grade whose inner area holds the outer area of
 * its cables (a Single core is its own round wire) within the fill limit for their count; over the
 * largest size, the fewest Conduits side by side, then the smallest size for that count. No Conduit
 * objects, no Conduit Warnings: a suggestion the BOM counts.
 */

/** The fill limits, in percent of a Conduit's inner area, by how many round items it holds. */
export interface FillLimits {
  readonly one: number;
  readonly two: number;
  readonly threePlus: number;
}

/** A Conduit suggestion: `count` Conduits of one type, side by side. */
export interface ConduitFit {
  readonly typeId: string;
  /** "MÜ II 20". */
  readonly name: string;
  readonly duty: ConduitDuty;
  readonly nominalMm: number;
  readonly innerDiameterMm: number;
  readonly outerDiameterMm: number;
  readonly count: number;
  /** Round items in all of them (cables, and each wire of Single cores). */
  readonly wires: number;
  /** The outer area of the items in the fullest Conduit (all of them when `count` is 1). */
  readonly areaMm2: number;
  /** One Conduit's inner area. */
  readonly conduitAreaMm2: number;
  /** The fullest Conduit's fill ratio, and the limit for its item count. */
  readonly fillPercent: number;
  readonly limitPercent: number;
}

const area = (d: number) => (Math.PI * d * d) / 4;
/** A fill this close over the limit still fits (float sums). */
const EPS = 1e-9;

/**
 * The smallest fit for round items of these outer diameters among these Conduit types (one grade):
 * one Conduit if any size holds them, else the fewest side by side (largest items first into the
 * emptiest), each the smallest size that holds its share. Null when nothing fits or there are no types.
 */
export function fitConduit(
  diameters: readonly number[],
  types: readonly ConduitType[],
  limits: FillLimits,
): ConduitFit | null {
  if (diameters.length === 0 || types.length === 0) return null;
  const sizes = [...types].sort((a, b) => a.innerDiameterMm - b.innerDiameterMm || compareIds(a.id, b.id));
  const items = [...diameters].sort((a, b) => b - a);
  const limitOf = (n: number) => (n === 1 ? limits.one : n === 2 ? limits.two : limits.threePlus);
  for (let count = 1; count <= items.length; count++) {
    const groups = Array.from({ length: count }, () => ({ area: 0, n: 0 }));
    for (const d of items) {
      const emptiest = groups.reduce((m, g) => (g.area < m.area ? g : m), groups[0]!);
      emptiest.area += area(d);
      emptiest.n++;
    }
    for (const type of sizes) {
      const inner = area(type.innerDiameterMm);
      if (!groups.every((g) => (g.area / inner) * 100 <= limitOf(g.n) + EPS)) continue;
      const fullest = groups.reduce((m, g) => (g.area > m.area ? g : m), groups[0]!);
      return {
        typeId: type.id,
        name: type.name,
        duty: type.duty,
        nominalMm: type.nominalMm,
        innerDiameterMm: type.innerDiameterMm,
        outerDiameterMm: type.outerDiameterMm,
        count,
        wires: items.length,
        areaMm2: fullest.area,
        conduitAreaMm2: inner,
        fillPercent: (fullest.area / inner) * 100,
        limitPercent: limitOf(fullest.n),
      };
    }
  }
  return null;
}

/** The project's fill limits. */
export const fillLimits = (settings: BomSettings): FillLimits => ({
  one: settings.fillLimitOnePercent,
  two: settings.fillLimitTwoPercent,
  threePlus: settings.fillLimitThreePlusPercent,
});

/** Attic Segments, Crossings and Ceiling runs take the attic grade; Drops, Wall zones and Device stubs the wall grade. */
export const dutyOf = (kind: SegmentKind, settings: BomSettings): ConduitDuty =>
  kind === "attic" || kind === "crossing" || kind === "ceiling-run"
    ? settings.atticConduitDuty
    : settings.wallConduitDuty;

/** One Conduit piece: adjacent Segments of the same size, laid as one run. */
export interface ConduitPiece {
  readonly id: string;
  readonly typeId: string;
  readonly count: number;
  /** Its Segments' numbers, in order. */
  readonly segments: readonly number[];
  readonly lengthMm: number;
}

/** One Conduit size to buy: `Ø 16 MÜ II · 57 m · 19 sticks of 3 m · 42 Segments`. */
export interface ConduitTotal {
  readonly typeId: string;
  readonly name: string;
  readonly duty: ConduitDuty;
  readonly nominalMm: number;
  /** Segment lengths × Conduits side by side, before waste. */
  readonly laidMm: number;
  /** Laid + Conduit waste, to whole metres. */
  readonly metres: number;
  readonly soldLengthM: number;
  /** `ceil(metres / sold length)`. */
  readonly sticks: number;
  /** Segments in this size. */
  readonly segments: number;
  /** Conduit pieces in this size. */
  readonly pieces: number;
}

export interface ConduitSection {
  /** By nominal size, then MÜ I, MÜ II, MÜ III. */
  readonly types: readonly ConduitTotal[];
  /** In the order of their first Segment. */
  readonly pieces: readonly ConduitPiece[];
  /** Segments no catalog Conduit of their grade holds: not counted. */
  readonly unfitted: readonly number[];
  /** Metres to buy over all sizes. */
  readonly totalM: number;
}

const DUTY_ORDER: Record<ConduitDuty, number> = { medium: 0, light: 1, "very-light": 2 };

/** Segments that run on into each other as one Conduit: the same place class (never a Drop or Device stub). */
const runClass = (kind: SegmentKind): string | null =>
  kind === "drop" || kind === "device-stub" ? null : kind === "crossing" ? "attic" : kind;

const key = (p: { x: number; y: number; z: number }) => `${p.x},${p.y},${p.z}`;

/** The BOM's Conduit section, from the Segments and their fits. */
export function conduitSection(
  plan: Plan,
  segments: readonly Segment[],
  settings: BomSettings,
): ConduitSection {
  const types = new Map(plan.catalog.conduitTypes.map((t) => [t.id, t]));
  const fitted = segments.filter((s) => s.conduit !== null);

  // Pieces: Segments of one class and one fit that share an end are one run.
  const parent = new Map<number, number>(fitted.map((s) => [s.number, s.number]));
  const find = (n: number): number => {
    let r = n;
    while (parent.get(r) !== r) r = parent.get(r)!;
    parent.set(n, r);
    return r;
  };
  const sizeKey = (s: Segment) => `${runClass(s.kind)}|${s.conduit!.typeId}|${s.conduit!.count}`;
  const atEnd = new Map<string, Segment[]>();
  for (const s of fitted) {
    if (runClass(s.kind) === null) continue;
    for (const e of new Set([key(s.pieces[0]![0]), key(s.pieces[s.pieces.length - 1]![1])]))
      atEnd.set(e, [...(atEnd.get(e) ?? []), s]);
  }
  for (const here of atEnd.values())
    for (let i = 1; i < here.length; i++)
      for (let j = 0; j < i; j++)
        if (sizeKey(here[i]!) === sizeKey(here[j]!)) {
          const [a, b] = [find(here[i]!.number), find(here[j]!.number)];
          if (a !== b) parent.set(Math.max(a, b), Math.min(a, b));
        }
  const byRoot = new Map<number, Segment[]>();
  for (const s of fitted) byRoot.set(find(s.number), [...(byRoot.get(find(s.number)) ?? []), s]);
  const pieces: ConduitPiece[] = [...byRoot.values()]
    .map((list) => ({
      id: deriveId("conduit", list[0]!.id),
      typeId: list[0]!.conduit!.typeId,
      count: list[0]!.conduit!.count,
      segments: list.map((s) => s.number),
      lengthMm: list.reduce((sum, s) => sum + s.lengthMm, 0),
    }))
    .sort((a, b) => a.segments[0]! - b.segments[0]!);

  const totals = new Map<string, { laidMm: number; segments: number; pieces: number }>();
  for (const s of fitted) {
    const t = totals.get(s.conduit!.typeId) ?? { laidMm: 0, segments: 0, pieces: 0 };
    t.laidMm += s.lengthMm * s.conduit!.count;
    t.segments++;
    totals.set(s.conduit!.typeId, t);
  }
  for (const p of pieces) totals.get(p.typeId)!.pieces++;
  const rows: ConduitTotal[] = [...totals]
    .flatMap(([typeId, t]) => {
      const type = types.get(typeId);
      if (type === undefined) return [];
      const metres = Math.ceil((t.laidMm / 1000) * (1 + settings.conduitWastePercent / 100) - 1e-6);
      return [
        {
          typeId,
          name: type.name,
          duty: type.duty,
          nominalMm: type.nominalMm,
          laidMm: t.laidMm,
          metres,
          soldLengthM: type.soldLengthM,
          sticks: Math.ceil(metres / type.soldLengthM - 1e-9),
          segments: t.segments,
          pieces: t.pieces,
        },
      ];
    })
    .sort(
      (a, b) =>
        a.nominalMm - b.nominalMm ||
        DUTY_ORDER[a.duty] - DUTY_ORDER[b.duty] ||
        compareIds(a.typeId, b.typeId),
    );
  return {
    types: rows,
    pieces,
    unfitted: segments.filter((s) => s.conduit === null).map((s) => s.number),
    totalM: rows.reduce((s, r) => s + r.metres, 0),
  };
}
