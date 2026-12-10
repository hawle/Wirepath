import { compareIds } from "../ids.ts";
import { boardProtection } from "../rcd-groups.ts";
import type { MeterId, Plan } from "../schema.ts";

/*
 * The BOM's Protection section (PRD #256 story 21, spec "Bill of materials"): per Meter, the board
 * parts straight from the protection suggestion (`boardProtection`), with no BOM logic of their
 * own: the main switch, the SPD, the RCDs by rating and poles, the MCBs (Circuits under an RCD or
 * with No RCD) and the RCBOs by curve, rating and poles, and the Impulse relays of its Circuits.
 */

export type ProtectionPartKind = "main-switch" | "spd" | "rcd" | "mcb" | "rcbo" | "impulse-relay";

export interface ProtectionPart {
  readonly kind: ProtectionPartKind;
  /** Rated current; absent on an SPD and an Impulse relay. */
  readonly ratingA?: number;
  /** MCB and RCBO curve. */
  readonly curve?: "B" | "C";
  /**
   * Poles as sold: 2 / 4 for a main switch, an RCD and an RCBO (1P+N, 3P+N); 1 / 3 for an MCB;
   * "1+1" / "3+1" for an SPD; absent on an Impulse relay.
   */
  readonly poles?: number | "1+1" | "3+1";
  readonly count: number;
  /** The Circuits it protects (MCBs, RCBOs, Impulse relays), by id. */
  readonly circuitIds: readonly string[];
}

export interface MeterProtection {
  readonly meterId: MeterId;
  /** Main switch, SPD, RCDs, MCBs, RCBOs, Impulse relays; each kind by rating, curve, poles. */
  readonly parts: readonly ProtectionPart[];
}

export interface ProtectionSection {
  /** Every Meter of the Plan, in its order. */
  readonly meters: readonly MeterProtection[];
  /** Every part to buy (the totals cell). */
  readonly totalParts: number;
}

const KIND_ORDER: readonly ProtectionPartKind[] = [
  "main-switch",
  "spd",
  "rcd",
  "mcb",
  "rcbo",
  "impulse-relay",
];

/** Plain text order (not locale-dependent, so the BOM is the same everywhere). */
const order = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Parts of one kind, counted by what tells them apart. */
function tally(
  kind: ProtectionPartKind,
  items: readonly {
    ratingA?: number;
    curve?: "B" | "C";
    poles?: ProtectionPart["poles"];
    circuitId?: string;
  }[],
): ProtectionPart[] {
  const rows = new Map<
    string,
    { part: Omit<ProtectionPart, "count" | "circuitIds">; ids: string[]; n: number }
  >();
  for (const item of items) {
    const key = `${item.curve ?? ""}|${item.ratingA ?? ""}|${item.poles ?? ""}`;
    const row = rows.get(key) ?? {
      part: {
        kind,
        ...(item.ratingA === undefined ? {} : { ratingA: item.ratingA }),
        ...(item.curve === undefined ? {} : { curve: item.curve }),
        ...(item.poles === undefined ? {} : { poles: item.poles }),
      },
      ids: [],
      n: 0,
    };
    row.n++;
    if (item.circuitId !== undefined) row.ids.push(item.circuitId);
    rows.set(key, row);
  }
  return [...rows.values()]
    .map(({ part, ids, n }) => ({ ...part, count: n, circuitIds: ids.sort(compareIds) }))
    .sort(
      (a, b) =>
        order(a.curve ?? "", b.curve ?? "") ||
        (a.ratingA ?? 0) - (b.ratingA ?? 0) ||
        order(String(a.poles ?? ""), String(b.poles ?? "")),
    );
}

export function protectionSection(plan: Plan): ProtectionSection {
  const meters = boardProtection(plan).map((board): MeterProtection => {
    const circuit = (id: string) => plan.circuits.find((c) => c.id === id)!;
    const mcbIds = [...board.rcds.flatMap((r) => r.circuitIds), ...board.noRcd];
    const on = new Set(board.circuitIds);
    const relays = plan.switchedOutputs
      .filter((o) => o.mode === "impulse-relay" && on.has(o.circuitId))
      .map((o) => ({ circuitId: o.circuitId }));
    const parts = [
      ...tally("main-switch", [board.mainSwitch]),
      ...tally("spd", [{ poles: board.spd.poles }]),
      ...tally(
        "rcd",
        board.rcds.map((r) => ({ ratingA: r.group.ratingA, poles: r.poles })),
      ),
      ...tally(
        "mcb",
        mcbIds.map((id) => ({ ...circuit(id).breaker, circuitId: id })),
      ),
      ...tally(
        "rcbo",
        board.rcbo.map((id) => {
          const { curve, ratingA, poles } = circuit(id).breaker;
          return { curve, ratingA, poles: poles === 3 ? 4 : 2, circuitId: id };
        }),
      ),
      ...tally("impulse-relay", relays),
    ].sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind));
    return { meterId: board.meter.id, parts };
  });
  return { meters, totalParts: meters.reduce((s, m) => s + m.parts.reduce((t, p) => t + p.count, 0), 0) };
}
