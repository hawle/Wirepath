import type { CableKind } from "./schema.ts";

/**
 * IDs of recalculated objects, derived from the IDs of what they connect.
 *
 * Format: `<type>:<part>:<part>...`, e.g. `cable:circuit-3:hub-link:box:space-1:room-junction:1.5:box:space-2:room-junction:1.5`.
 * The type comes first and ":" separates parts, so IDs read left to right. Parts are the IDs
 * (or small values) the object is built from. Every part is escaped (`%` -> `%25`, `:` -> `%3A`),
 * so no two different inputs can give the same ID, and IDs stay plain strings.
 * Same inputs always give the same ID; no counters are involved.
 *
 * Objects the user creates use counter IDs (`<type>-<n>`, see ids.ts) and never come from here.
 */

const escapePart = (part: string | number): string => String(part).replace(/%/g, "%25").replace(/:/g, "%3A");

/** The generic derivation: `deriveId("box", "space-1", "junction")` is `box:space-1:junction`. */
export function deriveId(type: string, ...parts: (string | number)[]): string {
  if (!/^[a-z][a-z-]*$/.test(type)) throw new Error(`invalid derived ID type: ${type}`);
  if (parts.length === 0) throw new Error("a derived ID needs at least one part");
  return [type, ...parts.map(escapePart)].join(":");
}

export interface CableEnds {
  circuitId: string;
  kind: CableKind;
  /** ID of the Box or Device the cable starts at. */
  from: string;
  /** ID of the Box or Device the cable ends at. */
  to: string;
  /** Distinguishes parallel cables with the same ends (a second Feeder); 1-based, default 1. */
  parallel?: number;
}

/**
 * A Wall pairs 1 or 2 Wall faces; the ID follows the faces, so it changes only when the faces do.
 * A face can hold several Walls of one face (unpaired stretches), and rarely a pair two Walls:
 * those IDs add the Wall's span on its first face, `wall:wall-face-3:0:1200`.
 */
export const wallId = (faceIds: string[], span?: { fromMm: number; toMm: number }): string =>
  deriveId("wall", ...[...faceIds].sort(), ...(span === undefined ? [] : [span.fromMm, span.toMm]));

/** A Box is identified by where it stands and what it is for. `crossSectionMm2` is null when cross-sections may mix. */
export const roomJunctionBoxId = (spaceId: string, crossSectionMm2: number | null): string =>
  deriveId("box", spaceId, "room-junction", crossSectionMm2 ?? "any");
/** A derived Device, Deep or Connection box belongs to one Device. */
export const deviceBoxId = (deviceId: string, type: "device" | "deep" | "connection"): string =>
  deriveId("box", deviceId, type);

export const cableId = ({ circuitId, kind, from, to, parallel = 1 }: CableEnds): string =>
  deriveId("cable", circuitId, kind, from, to, parallel);

const bodyOf = (id: string, type: string): string => {
  if (!id.startsWith(`${type}:`)) throw new Error(`${id} is not a ${type} ID`);
  return id.slice(type.length + 1);
};

/** A Route is owned by one Cable and shares its identity: `cable:<body>` gives `route:<body>`. */
export const routeId = (cable: string): string => `route:${bodyOf(cable, "cable")}`;

/** The nth (1-based) Route leg of a given kind in a Route. */
export const routeLegId = (route: string, kind: string, n: number): string =>
  `leg:${bodyOf(route, "route")}:${escapePart(kind)}:${n}`;

/** One Conductor per core of a Cable: its role, and the nth conductor of that role (travelers repeat). */
export const conductorId = (cable: string, role: string, n = 1): string =>
  `conductor:${bodyOf(cable, "cable")}:${escapePart(role)}:${n}`;

/** The nth (1-based) Joint of a Circuit at a location (a Box ID or a Device ID). */
export const jointId = (location: string, circuitId: string, n = 1): string =>
  deriveId("joint", location, circuitId, n);

/** An Underlay has no ID of its own (there is one per Level), so Warnings name it by its Level. */
export const underlayId = (levelId: string): string => deriveId("underlay", levelId);
