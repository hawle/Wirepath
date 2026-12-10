import { cableCores, type Core } from "./cable-cores.ts";
import { conductorId } from "./derived-ids.ts";
import type { Conductor, ConductorColour, ConductorRole } from "./derived.ts";
import type { Plan } from "./schema.ts";

/*
 * Conductors (Milestone 5, PRD #256 stories 7, 10, 17, 18; spec "Cable types and cores" → Colours):
 * one per core of a Cable, Spare cores included. Derived from `cableCores`, never saved. The
 * colours are data below, by core count for Sheathed cable (HD 308 S2, docs/research/hu-cable-types.md
 * section 4) and by role for Single cores.
 */

type Colour = ConductorColour;

/** The colours a Sheathed cable of 1–5 cores has (the first `cores` of the 1–2 core one). */
const SHEATHED_POOL: Readonly<Record<number, readonly Colour[]>> = {
  1: ["brown"],
  2: ["brown", "blue"],
  3: ["brown", "blue", "green-yellow"],
  4: ["brown", "black", "grey", "green-yellow"],
  5: ["brown", "blue", "green-yellow", "black", "grey"],
};
/** From this many cores a Sheathed cable is green-yellow plus numbered black cores. */
const NUMBERED_FROM = 6;

/** The colour a role takes when its cable has it free (Sheathed cable). */
const PREFERRED: Readonly<Partial<Record<ConductorRole, Colour>>> = {
  PE: "green-yellow",
  N: "blue",
  L: "brown",
  L1: "brown",
  L2: "black",
  L3: "grey",
};
/** What the other roles (Ls, Lp, Travelers, a second L) take of what is left: black, then grey. */
const EXTRA_ORDER: readonly Colour[] = ["black", "grey", "brown", "blue"];

/** A Single cores wire's colour by role. */
const SINGLE_CORE: Readonly<Record<ConductorRole, Colour>> = {
  L: "brown",
  L1: "brown",
  L2: "black",
  L3: "grey",
  N: "blue",
  PE: "green-yellow",
  Ls: "black",
  Lp: "black",
  traveler: "grey",
};

const ROLE_NAME: Readonly<Record<ConductorRole, string>> = {
  L: "L",
  L1: "L1",
  L2: "L2",
  L3: "L3",
  N: "N",
  PE: "PE",
  Ls: "Ls",
  Lp: "Lp",
  traveler: "Traveler",
};

interface Paint {
  readonly colour: Colour;
  readonly number?: number;
  readonly mark?: Colour;
  readonly label: string;
}

/** Colours of a Sheathed cable's cores: roles first (in core order), then its Spare cores. */
function sheathedPaint(roles: readonly (ConductorRole | undefined)[]): Paint[] {
  const total = roles.length;
  if (total >= NUMBERED_FROM) {
    // PE on the green-yellow core; N on numbered core 1 (marked blue); the rest numbered in order.
    let next = 1;
    const numbers = new Map<number, number>();
    const order = roles
      .map((role, i) => ({ role, i }))
      .sort((a, b) => Number(b.role === "N") - Number(a.role === "N") || a.i - b.i);
    for (const { role, i } of order) if (role !== "PE") numbers.set(i, next++);
    return roles.map((role, i): Paint => {
      if (role === "PE") return { colour: "green-yellow", label: "green-yellow" };
      const number = numbers.get(i)!;
      const name = role === undefined ? "Spare" : ROLE_NAME[role];
      return role === "N"
        ? { colour: "black", number, mark: "blue", label: `${number} · ${name} (mark blue)` }
        : { colour: "black", number, label: `${number} · ${name}` };
    });
  }
  const pool = [...(SHEATHED_POOL[total] ?? SHEATHED_POOL[2]!)];
  const paint: (Colour | undefined)[] = roles.map(() => undefined);
  const take = (colour: Colour) => {
    const at = pool.indexOf(colour);
    if (at < 0) return false;
    pool.splice(at, 1);
    return true;
  };
  // Each role takes its own colour if free, then the others take black, grey… of what is left.
  roles.forEach((role, i) => {
    const colour = role === undefined ? undefined : PREFERRED[role];
    if (colour !== undefined && take(colour)) paint[i] = colour;
  });
  roles.forEach((role, i) => {
    if (role === undefined || paint[i] !== undefined) return;
    const colour = EXTRA_ORDER.find((c) => pool.includes(c)) ?? pool[0];
    if (colour !== undefined && take(colour)) paint[i] = colour;
  });
  // Spare cores: whatever colour no role took, in the cable's own colour order.
  const own = SHEATHED_POOL[total] ?? SHEATHED_POOL[2]!;
  const spare = own.filter((c) => pool.includes(c));
  return paint.map((colour): Paint => {
    const c = colour ?? spare.shift() ?? "grey";
    return { colour: c, label: c };
  });
}

/** One wire per role: its colour by role, an Lp labelled as such (it shares black with Ls). */
function singleCorePaint(role: ConductorRole): Paint {
  const colour = SINGLE_CORE[role];
  return { colour, label: role === "Lp" ? `${colour} (Lp)` : colour };
}

const cache = new WeakMap<Plan, ReadonlyMap<string, readonly Conductor[]>>();

/**
 * Every Cable's Conductors, by Cable id: one per core, in the list order roles (core order) then
 * Spare cores. A Single cores cable has one wire per role and no Spare cores. A Sheathed type
 * with fewer cores than the cable has roles lists only the cores it has (the "Cable has too few
 * cores" Warning says so). Cached per Plan value; pure.
 */
export function conductors(plan: Plan): ReadonlyMap<string, readonly Conductor[]> {
  const cached = cache.get(plan);
  if (cached !== undefined) return cached;
  const types = new Map(plan.catalog.cableTypes.map((t) => [t.id, t]));
  const out = new Map<string, readonly Conductor[]>();
  for (const [cableId, cores] of cableCores(plan)) {
    const type = types.get(cores.typeId);
    const single = type?.kind === "single-core";
    const roles: Core[] = single ? [...cores.cores] : cores.cores.slice(0, type?.cores ?? cores.cores.length);
    const slots: (Core | undefined)[] = [...roles];
    if (!single) while (slots.length < (type?.cores ?? roles.length)) slots.push(undefined);
    const paint = single
      ? slots.map((core) => singleCorePaint(core!.role))
      : sheathedPaint(slots.map((core) => core?.role));
    const counts = new Map<string, number>();
    out.set(
      cableId,
      slots.map((core, i): Conductor => {
        const kind = core?.role ?? "spare";
        const n = (counts.get(kind) ?? 0) + 1;
        counts.set(kind, n);
        const { colour, number, mark, label } = paint[i]!;
        return {
          id: conductorId(cableId, kind, n),
          cableId,
          core: i + 1,
          ...(core === undefined ? {} : { role: core.role }),
          spare: core === undefined,
          colour,
          ...(number === undefined ? {} : { number }),
          ...(mark === undefined ? {} : { mark }),
          label,
          crossSectionMm2: type?.crossSectionMm2 ?? 0,
        };
      }),
    );
  }
  cache.set(plan, out);
  return out;
}
