import { compareIds } from "../ids.ts";
import { CABLE_KIND_NAME, cableCores } from "../cable-cores.ts";
import type { Warning } from "../derived.ts";
import type { Plan } from "../schema.ts";

/*
 * The wiring Warnings (PRD #256 stories 5, 6 and 8), from each cable's roles (cable-cores.ts).
 */

/** Cores past the largest catalog cable, laid as parallel cables: one Warning per set, naming its kind. */
export function cableCoreOverflow(plan: Plan): Warning[] {
  const cores = cableCores(plan);
  const cables = [...plan.cables].sort((a, b) => compareIds(a.id, b.id));
  return cables.flatMap((cable): Warning[] => {
    const own = cores.get(cable.id);
    if (own === undefined || own.parallel !== 1 || own.parallelCount < 2) return [];
    const parallel = cables.filter(
      (c) =>
        c.circuitId === cable.circuitId &&
        c.kind === cable.kind &&
        c.from === cable.from &&
        c.to === cable.to,
    );
    const total = parallel.reduce(
      (n, c) => n + (cores.get(c.id)?.cores.filter((x) => c === cable || x.role !== "PE").length ?? 0),
      0,
    );
    return [
      {
        ruleId: "cable-core-overflow",
        severity: "warning",
        objectIds: parallel.map((c) => c.id),
        params: { kind: cable.kind, cores: total, cables: parallel.length },
        message: `Cable core overflow: the ${CABLE_KIND_NAME[cable.kind]} needs ${total} cores, laid as ${parallel.length} parallel cables`,
      },
    ];
  });
}

/** A cable whose type has fewer cores than its roles (a type the user picked is kept). */
export function cableTooFewCores(plan: Plan): Warning[] {
  const cores = cableCores(plan);
  return plan.cables.flatMap((cable): Warning[] => {
    const own = cores.get(cable.id);
    if (own === undefined || own.missingCores === 0) return [];
    const count = own.cores.length;
    return [
      {
        ruleId: "cable-too-few-cores",
        severity: "warning",
        objectIds: [cable.id],
        params: { cores: count, typeCores: count - own.missingCores },
        message: `Cable has too few cores: ${count} roles on a ${count - own.missingCores}-core cable`,
      },
    ];
  });
}

/**
 * A switch whose gangs work lights on two Circuits: its cable carries an L of each (or, at the
 * far end of a two-way pair, one Circuit's Ls common beside the other's L).
 */
export function switchOnTwoCircuits(plan: Plan): Warning[] {
  const cores = cableCores(plan);
  return plan.cables.flatMap((cable): Warning[] => {
    if (cable.kind !== "switch-cable") return [];
    const circuits = [
      ...new Set(
        (cores.get(cable.id)?.cores ?? [])
          .filter((c) => c.role !== "N" && c.role !== "PE")
          .map((c) => c.circuitId),
      ),
    ];
    if (circuits.length < 2) return [];
    return [
      {
        ruleId: "switch-on-two-circuits",
        severity: "warning",
        objectIds: [cable.to, ...circuits],
        message: "Switch on two Circuits",
      },
    ];
  });
}
