import type { CableKind } from "../../../src/index.ts";

/*
 * Sample house hand count (#263; PRD #256 "Testing Decisions → Sample house hand count").
 *
 * Counted by hand, box by box, from `sample-plan.json` (the Milestone 5 re-trace, #258) and the rules in
 * PRD #256 stories 2–4 and 11–13, before any Joint code existed. Nothing here calls the engine. #264
 * compares the BOM's Joints Per box view with `joints` row by row; #268 updates any row that Circuit
 * splitting changes, with a reason.
 *
 * What the plan holds (`neutralAtSwitch` on, so every switch cable carries N):
 * - 13 Room junction boxes. The "box Bedroom 3" hand edit placed `box-1` (1.5 mm²) and `box-2` (2.5 mm²).
 * - Every switched output is one-way with its switch and light on the same box, except the Kitchen +
 *   Laundry link (switched-output-9, L1): a two-way pair, the Laundry switch on the Laundry box and the
 *   Kitchen switch on the Kitchen box, one light on each box.
 * - Lights `Lx` are 1.5 mm², sockets `Sx` and appliances `Dx` 2.5 mm². The board is not a box.
 *
 * Rules applied:
 * - Roles per cable (story 2): Feeder / Hub link L, N, PE + riding cores; Socket chain hop L, N, PE;
 *   Light chain hop Ls, N, PE; one-way switch cable L, PE, Ls, N; two-way switch cable common,
 *   Traveler 1, Traveler 2, PE, N; 3-phase device L1, L2, L3, N, PE. Fewest-core type, no 4-core
 *   (story 3), so 4 roles → 5×1.5. The saved plan's catalog still lists `nym-j-4x1.5` until #260
 *   re-saves the fixtures with the Milestone 5 catalog; this count assumes that catalog.
 * - Riding cores (story 4): the two-way pair's Travelers ride the L1 Hub link Laundry → Kitchen (+2),
 *   and so does its Switched line (+1), because the lights hang off both boxes. That Hub link carries
 *   6 roles → 7×1.5.
 * - Two-way choice (the PRD leaves it open with lights on two boxes): L feeds the common of the
 *   Kitchen switch (the box further from the board), and the Laundry switch's common gives Ls. Then the
 *   L that the Hub link brings to the Kitchen box has a job there and no conductor ends unused in a box.
 *   The other way round would leave the Kitchen box with a lone L and move the Ls Wago-3 to the Kitchen.
 * - Joints (stories 11–12): one per Circuit per role in each box, counting every conductor that ends in
 *   it; 2 → Wago-2, 3 → Wago-3, 4–5 → Wago-5, past 5 two Wagos and a jumper (none in the sample: the
 *   biggest Joint has 4 conductors). Travelers join switch cable to Hub link in a Wago-2 in each box.
 * - Boxes (story 13): mid-chain socket → Deep box with 3 × Wago-3 (in, out, tail to the socket); last socket, wall
 *   light, socket-ending appliance → Device box on its terminals; switch → Device box with its unused N
 *   capped in a Wago-2; hardwired appliance → Connection box; ceiling light → no box. One Device box per
 *   gang (every wall device here is 1-gang).
 *
 * Shape (for #264):
 * - `boxes`: one row per box. `at` is the Room junction box id, or for a derived box the id of the
 *   device it sits behind. `count` is the boxes bought (1 per gang).
 * - `joints`: one row per Wago Joint: box (`at`), Circuit label, role, conductors, Wagos, jumper. Joints
 *   on device terminals have no row (the box row says so). A Per box view line
 *   "L2: N 4 → Wago 5 · PE 4 → Wago 5 · …" is the rows with the same `at` and `circuit`.
 * - `cables`: one row per cable (= one piece; no overflow here), keyed by Circuit label, kind, from, to.
 * - `totals`: written out by hand; the test checks they are the sums of the rows.
 */

export type WagoSize = 2 | 3 | 5;
export type BoxKind = "room-junction" | "device" | "deep" | "connection";
export type JointRole = "L" | "N" | "PE" | "Ls" | "Traveler 1" | "Traveler 2";
/** A cable core's role; "common" is a two-way switch's common terminal (L at one end, Ls at the other). */
export type CableRole = JointRole | "L1" | "L2" | "L3" | "common";
/** Sheathed cable `MBCu (NYM-J) cores × Cross-section`, named by size so catalog id renames don't matter. */
export type CableSize = "3×1.5" | "5×1.5" | "7×1.5" | "3×2.5" | "5×2.5" | "3×4";

export interface HandCountBox {
  /** Room junction box id, or the device the derived box sits behind. */
  at: string;
  name: string;
  kind: BoxKind;
  /** Boxes bought: one per gang for a Device or Deep box. */
  count: number;
  reason: string;
}

export interface HandCountJoint {
  at: string;
  /** Circuit label as the plan has it ("L2"). */
  circuit: string;
  role: JointRole;
  conductors: number;
  /** One Wago, or two linked by a jumper past 5 conductors. */
  wagos: readonly WagoSize[];
  jumper: boolean;
  reason: string;
}

export interface HandCountCable {
  circuit: string;
  kind: CableKind;
  from: string;
  to: string;
  roles: readonly CableRole[];
  type: CableSize;
  reason: string;
}

export interface HandCountTotals {
  wagos: Record<WagoSize, number>;
  jumpers: number;
  boxes: Record<BoxKind, number>;
  pieces: Record<CableSize, number>;
}

export interface HandCount {
  boxes: readonly HandCountBox[];
  joints: readonly HandCountJoint[];
  cables: readonly HandCountCable[];
  totals: HandCountTotals;
}

const BOARD = "device-1";
const LIVING_15 = "box:space-2:room-junction:1.5";
const LIVING_25 = "box:space-2:room-junction:2.5";
const LAUNDRY_15 = "box:space-3:room-junction:1.5";
const BATH_15 = "box:space-4:room-junction:1.5";
const BATH_25 = "box:space-4:room-junction:2.5";
const BED1_15 = "box:space-5:room-junction:1.5";
const BED1_25 = "box:space-5:room-junction:2.5";
const BED2_15 = "box:space-6:room-junction:1.5";
const BED2_25 = "box:space-6:room-junction:2.5";
const BED3_15 = "box-1";
const BED3_25 = "box-2";
const KITCHEN_15 = "box:space-8:room-junction:1.5";
const KITCHEN_25 = "box:space-8:room-junction:2.5";

const derived = (at: string, name: string, kind: BoxKind, reason: string): HandCountBox => ({
  at,
  name,
  kind,
  count: 1,
  reason,
});
const room = (at: string, name: string, reason: string) => derived(at, name, "room-junction", reason);

const BOXES: readonly HandCountBox[] = [
  room(LIVING_15, "Living box (1.5 mm²)", "Saved Room junction box: L2 (Living light) and L4 (Outdoor light)"),
  room(LIVING_25, "Living box (2.5 mm²)", "Saved Room junction box: S3 (Living sockets) and S6 (Outdoor socket)"),
  room(LAUNDRY_15, "Laundry box", "Saved Room junction box: L1 Feeder lands here, two-way Laundry switch"),
  room(BATH_15, "Bathroom box (1.5 mm²)", "Saved Room junction box: L2 Hub link end, Bathroom light"),
  room(BATH_25, "Bathroom box (2.5 mm²)", "Saved Room junction box: S5 Bathroom socket"),
  room(BED1_15, "Bedroom 1 box (1.5 mm²)", "Saved Room junction box: L3 Feeder lands here"),
  room(BED1_25, "Bedroom 1 box (2.5 mm²)", "Saved Room junction box: S2 (Bedroom 1 sockets hand edit)"),
  room(BED2_15, "Bedroom 2 box (1.5 mm²)", "Saved Room junction box: L3 passes on to Bedroom 3"),
  room(BED2_25, "Bedroom 2 box (2.5 mm²)", "Saved Room junction box: S4 Hub link end"),
  room(BED3_15, "Bedroom 3 box (1.5 mm²)", "Placed by hand (box Bedroom 3 hand edit): L3 Hub link end"),
  room(BED3_25, "Bedroom 3 box (2.5 mm²)", "Placed by hand (box Bedroom 3 hand edit): S4 Feeder lands here"),
  room(KITCHEN_15, "Kitchen box (1.5 mm²)", "Saved Room junction box: L1 Hub link end, two-way Kitchen switch"),
  room(KITCHEN_25, "Kitchen box (2.5 mm²)", "Saved Room junction box: S1 Kitchen sockets"),

  derived("device-3", "Living switch", "device", "Switch (L2) → Device box; its unused N capped"),
  derived("device-34", "Living switch, Outdoor light", "device", "Switch (L4) → Device box; its unused N capped"),
  derived("device-4", "Living socket, last", "device", "S3 chain box → device-5 → device-4: last → Device box"),
  derived("device-5", "Living socket, mid-chain", "deep", "S3 chain box → device-5 → device-4: mid → Deep box"),
  derived("device-7", "Kitchen switch", "device", "Two-way switch (L1) → Device box; its unused N capped"),
  derived("device-8", "Kitchen cooktop", "connection", "Hardwired appliance (D1, direct) → Connection box"),
  derived("device-9", "Kitchen oven", "connection", "Hardwired appliance (D2, direct) → Connection box"),
  derived("device-10", "Kitchen dishwasher", "device", "Socket-ending appliance, only device of D3 → as a last socket"),
  derived("device-11", "Kitchen socket 1", "deep", "S1 chain box → 11 → 14 → 13 → 12: device-11 mid → Deep box"),
  derived("device-14", "Kitchen socket 2", "deep", "S1 chain box → 11 → 14 → 13 → 12: device-14 mid → Deep box"),
  derived("device-13", "Kitchen socket 3", "deep", "S1 chain box → 11 → 14 → 13 → 12: device-13 mid → Deep box"),
  derived("device-12", "Kitchen socket 4, last", "device", "S1 chain ends at device-12 → Device box"),
  derived("device-16", "Laundry switch", "device", "Two-way switch (L1) → Device box; its unused N capped"),
  derived("device-18", "Bathroom switch", "device", "Switch (L2) → Device box; its unused N capped"),
  derived("device-19", "Bathroom socket", "device", "Only socket of S5 → last in chain → Device box"),
  derived("device-21", "Bedroom 1 switch", "device", "Switch (L3) → Device box; its unused N capped"),
  derived("device-22", "Bedroom 1 socket, mid-chain", "deep", "S2 chain box → device-22 → device-23: mid → Deep box"),
  derived("device-23", "Bedroom 1 socket, last", "device", "S2 chain ends at device-23 → Device box"),
  derived("device-25", "Bedroom 3 switch", "device", "Switch (L3) → Device box; its unused N capped"),
  derived("device-27", "Bedroom 3 socket, mid-chain", "deep", "S4 chain box-2 → device-27 → device-26: mid → Deep box"),
  derived("device-26", "Bedroom 3 socket, last", "device", "S4 chain ends at device-26 → Device box"),
  derived("device-29", "Bedroom 2 switch", "device", "Switch (L3) → Device box; its unused N capped"),
  derived("device-30", "Bedroom 2 socket, mid-chain", "deep", "S4 chain box → device-30 → device-31: mid → Deep box"),
  derived("device-31", "Bedroom 2 socket, last", "device", "S4 chain ends at device-31 → Device box"),
  derived("device-32", "Outdoor wall light", "device", "Wall light, only light of L4's chain → Device box"),
  derived("device-33", "Outdoor socket", "device", "Only socket of S6 → last in chain → Device box"),
];

const ROLES_LNPE = ["L", "N", "PE"] as const;
const ROLES_LIGHT_HOP = ["Ls", "N", "PE"] as const;
const ROLES_ONE_WAY_SWITCH = ["L", "PE", "Ls", "N"] as const;
const ROLES_TWO_WAY_SWITCH = ["common", "Traveler 1", "Traveler 2", "PE", "N"] as const;

const wago = (conductors: number): readonly WagoSize[] => {
  if (conductors <= 2) return [2];
  if (conductors === 3) return [3];
  if (conductors <= 5) return [5];
  // No Joint in the sample has more than 5; one that does needs its linked pair counted by hand.
  throw new Error(`${conductors} conductors: count the linked Wagos and jumper by hand`);
};

const joint = (at: string, circuit: string, role: JointRole, conductors: number, reason: string): HandCountJoint => ({
  at,
  circuit,
  role,
  conductors,
  wagos: wago(conductors),
  jumper: false,
  reason,
});

/** A socket's Socket chain cable in, cable out and the tail to its terminals meet in a Wago-3 per role. */
const deepBox = (at: string, circuit: string): HandCountJoint[] =>
  ROLES_LNPE.map((role) =>
    joint(at, circuit, role, 3, `${role}: chain hop in + chain hop out + tail to the socket`),
  );

/** A switch cable's N has no job at a plain switch: capped alone in a Wago-2. */
const nCap = (at: string, circuit: string): HandCountJoint =>
  joint(at, circuit, "N", 1, "Unused N of the switch cable, capped with a Wago-2");

/** A socket Feeder that lands in a box and leaves as one Socket chain: one Wago-2 per role. */
const passOn = (at: string, circuit: string, from: string, to: string): HandCountJoint[] =>
  ROLES_LNPE.map((role) => joint(at, circuit, role, 2, `${role}: ${from} + ${to}`));

const JOINTS: readonly HandCountJoint[] = [
  // Living box (1.5 mm²): L2 Feeder in, Hub link on to the Bathroom, Living switch, Living light.
  joint(LIVING_15, "L2", "L", 3, "Feeder + Hub link to Bathroom + switch cable L"),
  joint(LIVING_15, "L2", "N", 4, "Feeder + Hub link + switch cable N + Light chain hop to the light"),
  joint(LIVING_15, "L2", "PE", 4, "Feeder + Hub link + switch cable + Light chain hop"),
  joint(LIVING_15, "L2", "Ls", 2, "Switch cable Ls + Light chain hop Ls (switch and light on this box)"),
  // Living box (1.5 mm²): L4 Feeder in, Outdoor light's switch in the Living, Outdoor wall light.
  joint(LIVING_15, "L4", "L", 2, "Feeder + switch cable L"),
  joint(LIVING_15, "L4", "N", 3, "Feeder + switch cable N + Light chain hop to the Outdoor light"),
  joint(LIVING_15, "L4", "PE", 3, "Feeder + switch cable + Light chain hop"),
  joint(LIVING_15, "L4", "Ls", 2, "Switch cable Ls + Light chain hop Ls"),
  // Living box (2.5 mm²): two socket Circuits, each Feeder in and one chain out.
  ...passOn(LIVING_25, "S3", "Feeder", "chain hop to device-5"),
  ...passOn(LIVING_25, "S6", "Feeder", "chain hop to the Outdoor socket"),
  // Laundry box: L1 Feeder in, Hub link on to the Kitchen, the Laundry switch (Ls end of the pair).
  joint(LAUNDRY_15, "L1", "L", 2, "Feeder + Hub link to Kitchen (L goes on to the Kitchen switch)"),
  joint(LAUNDRY_15, "L1", "N", 4, "Feeder + Hub link + switch cable N + Light chain hop to the light"),
  joint(LAUNDRY_15, "L1", "PE", 4, "Feeder + Hub link + switch cable + Light chain hop"),
  joint(LAUNDRY_15, "L1", "Ls", 3, "Laundry switch common + Light chain hop + Ls riding the Hub link"),
  joint(LAUNDRY_15, "L1", "Traveler 1", 2, "Laundry switch Traveler 1 + Hub link Traveler 1"),
  joint(LAUNDRY_15, "L1", "Traveler 2", 2, "Laundry switch Traveler 2 + Hub link Traveler 2"),
  // Bathroom box (1.5 mm²): L2 Hub link end, Bathroom switch and light.
  joint(BATH_15, "L2", "L", 2, "Hub link from Living + switch cable L"),
  joint(BATH_15, "L2", "N", 3, "Hub link + switch cable N + Light chain hop"),
  joint(BATH_15, "L2", "PE", 3, "Hub link + switch cable + Light chain hop"),
  joint(BATH_15, "L2", "Ls", 2, "Switch cable Ls + Light chain hop Ls"),
  ...passOn(BATH_25, "S5", "Feeder", "chain hop to the socket"),
  // Bedroom 1 box (1.5 mm²): L3 Feeder in, Hub link on to Bedroom 2, switch and light.
  joint(BED1_15, "L3", "L", 3, "Feeder + Hub link to Bedroom 2 + switch cable L"),
  joint(BED1_15, "L3", "N", 4, "Feeder + Hub link + switch cable N + Light chain hop"),
  joint(BED1_15, "L3", "PE", 4, "Feeder + Hub link + switch cable + Light chain hop"),
  joint(BED1_15, "L3", "Ls", 2, "Switch cable Ls + Light chain hop Ls"),
  ...passOn(BED1_25, "S2", "Feeder", "chain hop to device-22"),
  // Bedroom 2 box (1.5 mm²): L3 Hub link in from Bedroom 1, on to Bedroom 3, switch and light.
  joint(BED2_15, "L3", "L", 3, "Hub link in + Hub link on to Bedroom 3 + switch cable L"),
  joint(BED2_15, "L3", "N", 4, "Hub link in + Hub link on + switch cable N + Light chain hop"),
  joint(BED2_15, "L3", "PE", 4, "Hub link in + Hub link on + switch cable + Light chain hop"),
  joint(BED2_15, "L3", "Ls", 2, "Switch cable Ls + Light chain hop Ls"),
  ...passOn(BED2_25, "S4", "Hub link from Bedroom 3", "chain hop to device-30"),
  // Bedroom 3 box (1.5 mm²): L3 Hub link end, switch and light.
  joint(BED3_15, "L3", "L", 2, "Hub link from Bedroom 2 + switch cable L"),
  joint(BED3_15, "L3", "N", 3, "Hub link + switch cable N + Light chain hop"),
  joint(BED3_15, "L3", "PE", 3, "Hub link + switch cable + Light chain hop"),
  joint(BED3_15, "L3", "Ls", 2, "Switch cable Ls + Light chain hop Ls"),
  // Bedroom 3 box (2.5 mm²): S4 Feeder in, Hub link on to Bedroom 2, chain to device-27.
  joint(BED3_25, "S4", "L", 3, "Feeder + Hub link to Bedroom 2 + chain hop to device-27"),
  joint(BED3_25, "S4", "N", 3, "Feeder + Hub link to Bedroom 2 + chain hop to device-27"),
  joint(BED3_25, "S4", "PE", 3, "Feeder + Hub link to Bedroom 2 + chain hop to device-27"),
  // Kitchen box (1.5 mm²): L1 Hub link end, the Kitchen switch (L end of the pair), Kitchen light.
  joint(KITCHEN_15, "L1", "L", 2, "Hub link L + Kitchen switch common"),
  joint(KITCHEN_15, "L1", "N", 3, "Hub link + switch cable N + Light chain hop"),
  joint(KITCHEN_15, "L1", "PE", 3, "Hub link + switch cable + Light chain hop"),
  joint(KITCHEN_15, "L1", "Ls", 2, "Ls riding the Hub link from the Laundry switch + Light chain hop"),
  joint(KITCHEN_15, "L1", "Traveler 1", 2, "Hub link Traveler 1 + Kitchen switch Traveler 1"),
  joint(KITCHEN_15, "L1", "Traveler 2", 2, "Hub link Traveler 2 + Kitchen switch Traveler 2"),
  ...passOn(KITCHEN_25, "S1", "Feeder", "chain hop to device-11"),

  // Deep boxes: mid-chain sockets.
  ...deepBox("device-5", "S3"),
  ...deepBox("device-11", "S1"),
  ...deepBox("device-14", "S1"),
  ...deepBox("device-13", "S1"),
  ...deepBox("device-22", "S2"),
  ...deepBox("device-27", "S4"),
  ...deepBox("device-30", "S4"),

  // Switch Device boxes: neutral-at-switch is on, so each switch cable brings an N the switch can't use.
  nCap("device-3", "L2"),
  nCap("device-34", "L4"),
  nCap("device-7", "L1"),
  nCap("device-16", "L1"),
  nCap("device-18", "L2"),
  nCap("device-21", "L3"),
  nCap("device-25", "L3"),
  nCap("device-29", "L3"),
];


const cable = (
  circuit: string,
  kind: CableKind,
  from: string,
  to: string,
  roles: readonly CableRole[],
  type: CableSize,
  reason: string,
): HandCountCable => ({ circuit, kind, from, to, roles, type, reason });

const why3x15 = "L, N, PE at 1.5 mm², nothing rides → 3×1.5";
const why3x25 = "L, N, PE at 2.5 mm² → 3×2.5";
const whyLightHop = "Light chain hop: Ls, N, PE → 3×1.5";
const whyOneWay = "One-way 1-gang switch cable with N: 4 roles, no 4-core → 5×1.5 (1 Spare core)";
const whyTwoWay = "Two-way switch cable: common, 2 Travelers, PE, N → 5×1.5";

const CABLES: readonly HandCountCable[] = [
  // L2 (Lighting – Living/Bath)
  cable("L2", "feeder", BOARD, LIVING_15, ROLES_LNPE, "3×1.5", `Feeder: ${why3x15}`),
  cable("L2", "hub-link", LIVING_15, BATH_15, ROLES_LNPE, "3×1.5", `Hub link: ${why3x15} (switches and lights share boxes)`),
  cable("L2", "chain-hop", LIVING_15, "device-2", ROLES_LIGHT_HOP, "3×1.5", whyLightHop),
  cable("L2", "chain-hop", BATH_15, "device-17", ROLES_LIGHT_HOP, "3×1.5", whyLightHop),
  cable("L2", "switch-cable", LIVING_15, "device-3", ROLES_ONE_WAY_SWITCH, "5×1.5", whyOneWay),
  cable("L2", "switch-cable", BATH_15, "device-18", ROLES_ONE_WAY_SWITCH, "5×1.5", whyOneWay),
  // S3 (Sockets – Living/Dining)
  cable("S3", "feeder", BOARD, LIVING_25, ROLES_LNPE, "3×2.5", `Feeder: ${why3x25}`),
  cable("S3", "chain-hop", LIVING_25, "device-5", ROLES_LNPE, "3×2.5", `Socket chain hop: ${why3x25}`),
  cable("S3", "chain-hop", "device-5", "device-4", ROLES_LNPE, "3×2.5", `Socket chain hop: ${why3x25}`),
  // L1 (Lighting – Kitchen/Dining), the two-way pair
  cable("L1", "feeder", BOARD, LAUNDRY_15, ROLES_LNPE, "3×1.5", `Feeder: ${why3x15} (the two-way pair starts at the Laundry box, so nothing rides)`),
  cable(
    "L1",
    "hub-link",
    LAUNDRY_15,
    KITCHEN_15,
    [...ROLES_LNPE, "Ls", "Traveler 1", "Traveler 2"],
    "7×1.5",
    "Hub link: L, N, PE + Ls and 2 Travelers riding between the two switches' boxes = 6 → 7×1.5 (1 Spare core)",
  ),
  cable("L1", "chain-hop", LAUNDRY_15, "device-15", ROLES_LIGHT_HOP, "3×1.5", whyLightHop),
  cable("L1", "chain-hop", KITCHEN_15, "device-6", ROLES_LIGHT_HOP, "3×1.5", whyLightHop),
  cable("L1", "switch-cable", LAUNDRY_15, "device-16", ROLES_TWO_WAY_SWITCH, "5×1.5", whyTwoWay),
  cable("L1", "switch-cable", KITCHEN_15, "device-7", ROLES_TWO_WAY_SWITCH, "5×1.5", whyTwoWay),
  // D1–D3 (dedicated appliances, direct)
  cable("D1", "direct", BOARD, "device-8", ["L1", "L2", "L3", "N", "PE"], "5×2.5", "3-phase cooktop: L1, L2, L3, N, PE → 5×2.5"),
  cable(
    "D2",
    "direct",
    BOARD,
    "device-9",
    ROLES_LNPE,
    "3×4",
    "1-phase oven, 3.5 kW over B16 (2.9 kW) so B20 on 4 mm²: L, N, PE → 3×4",
  ),
  cable("D3", "direct", BOARD, "device-10", ROLES_LNPE, "3×2.5", `1-phase dishwasher: ${why3x25}`),
  // S1 (Sockets – Kitchen)
  cable("S1", "feeder", BOARD, KITCHEN_25, ROLES_LNPE, "3×2.5", `Feeder: ${why3x25}`),
  cable("S1", "chain-hop", KITCHEN_25, "device-11", ROLES_LNPE, "3×2.5", `Socket chain hop: ${why3x25}`),
  cable("S1", "chain-hop", "device-11", "device-14", ROLES_LNPE, "3×2.5", `Socket chain hop: ${why3x25}`),
  cable("S1", "chain-hop", "device-14", "device-13", ROLES_LNPE, "3×2.5", `Socket chain hop: ${why3x25}`),
  cable("S1", "chain-hop", "device-13", "device-12", ROLES_LNPE, "3×2.5", `Socket chain hop: ${why3x25}`),
  // S5 (Sockets – Bathroom)
  cable("S5", "feeder", BOARD, BATH_25, ROLES_LNPE, "3×2.5", `Feeder: ${why3x25}`),
  cable("S5", "chain-hop", BATH_25, "device-19", ROLES_LNPE, "3×2.5", `Socket chain hop: ${why3x25}`),
  // L3 (Lighting – Bedrooms)
  cable("L3", "feeder", BOARD, BED1_15, ROLES_LNPE, "3×1.5", `Feeder: ${why3x15}`),
  cable("L3", "hub-link", BED1_15, BED2_15, ROLES_LNPE, "3×1.5", `Hub link: ${why3x15}`),
  cable("L3", "hub-link", BED2_15, BED3_15, ROLES_LNPE, "3×1.5", `Hub link: ${why3x15}`),
  cable("L3", "chain-hop", BED1_15, "device-20", ROLES_LIGHT_HOP, "3×1.5", whyLightHop),
  cable("L3", "chain-hop", BED2_15, "device-28", ROLES_LIGHT_HOP, "3×1.5", whyLightHop),
  cable("L3", "chain-hop", BED3_15, "device-24", ROLES_LIGHT_HOP, "3×1.5", whyLightHop),
  cable("L3", "switch-cable", BED1_15, "device-21", ROLES_ONE_WAY_SWITCH, "5×1.5", whyOneWay),
  cable("L3", "switch-cable", BED2_15, "device-29", ROLES_ONE_WAY_SWITCH, "5×1.5", whyOneWay),
  cable("L3", "switch-cable", BED3_15, "device-25", ROLES_ONE_WAY_SWITCH, "5×1.5", whyOneWay),
  // S4 (Sockets – Bedrooms)
  cable("S4", "feeder", BOARD, BED3_25, ROLES_LNPE, "3×2.5", `Feeder: ${why3x25}`),
  cable("S4", "hub-link", BED3_25, BED2_25, ROLES_LNPE, "3×2.5", `Hub link: ${why3x25}`),
  cable("S4", "chain-hop", BED3_25, "device-27", ROLES_LNPE, "3×2.5", `Socket chain hop: ${why3x25}`),
  cable("S4", "chain-hop", "device-27", "device-26", ROLES_LNPE, "3×2.5", `Socket chain hop: ${why3x25}`),
  cable("S4", "chain-hop", BED2_25, "device-30", ROLES_LNPE, "3×2.5", `Socket chain hop: ${why3x25}`),
  cable("S4", "chain-hop", "device-30", "device-31", ROLES_LNPE, "3×2.5", `Socket chain hop: ${why3x25}`),
  // L4 (Lighting – Outdoor)
  cable("L4", "feeder", BOARD, LIVING_15, ROLES_LNPE, "3×1.5", `Feeder: ${why3x15}`),
  cable("L4", "chain-hop", LIVING_15, "device-32", ROLES_LIGHT_HOP, "3×1.5", whyLightHop),
  cable("L4", "switch-cable", LIVING_15, "device-34", ROLES_ONE_WAY_SWITCH, "5×1.5", whyOneWay),
  // S6 (Sockets – Other: the Outdoor socket)
  cable("S6", "feeder", BOARD, LIVING_25, ROLES_LNPE, "3×2.5", `Feeder: ${why3x25}`),
  cable("S6", "chain-hop", LIVING_25, "device-33", ROLES_LNPE, "3×2.5", `Socket chain hop: ${why3x25}`),
  // S2 (Bedroom 1 sockets, the hand-edit Circuit)
  cable("S2", "feeder", BOARD, BED1_25, ROLES_LNPE, "3×2.5", `Feeder: ${why3x25}`),
  cable("S2", "chain-hop", BED1_25, "device-22", ROLES_LNPE, "3×2.5", `Socket chain hop: ${why3x25}`),
  cable("S2", "chain-hop", "device-22", "device-23", ROLES_LNPE, "3×2.5", `Socket chain hop: ${why3x25}`),
];

export const SAMPLE_HAND_COUNT: HandCount = {
  boxes: BOXES,
  joints: JOINTS,
  cables: CABLES,
  totals: {
    // Room junction boxes 34 + switch N caps 8 = 42; Room junction boxes 15 + Deep boxes 7 × 3 = 36;
    // Room junction boxes 8 (the N and PE of L2 Living, L1 Laundry, L3 Bedroom 1 and Bedroom 2).
    wagos: { 2: 42, 3: 36, 5: 8 },
    jumpers: 0,
    // Device boxes: 7 last sockets + dishwasher + 8 switches + Outdoor wall light = 17, all 1-gang.
    boxes: { "room-junction": 13, device: 17, deep: 7, connection: 2 },
    // 48 cables, one piece each.
    pieces: { "3×1.5": 15, "5×1.5": 8, "7×1.5": 1, "3×2.5": 22, "5×2.5": 1, "3×4": 1 },
  },
};
