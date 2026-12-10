import type { Plan } from "./schema.ts";

/**
 * Rules across objects that the shape alone cannot express, checked after references:
 * every Level has exactly one Outdoor Space and at most one Underlay; a Circuit's locked order
 * lists each box once, hangs each chain off a box in that order and puts each device in one chain; a switch gang is on one Switched output
 * at most. Errors read
 * `<json path>: <problem>`.
 */
export function checkInvariants(plan: Plan): string[] {
  const errors: string[] = [];
  plan.levels.forEach((level, i) => {
    const underlays = plan.underlays.filter((u) => u.levelId === level.id).length;
    if (underlays > 1) errors.push(`levels[${i}]: ${level.id} has ${underlays} Underlays`);
    const outdoor = plan.spaces.filter((s) => s.levelId === level.id && s.kind === "outdoor");
    if (outdoor.length === 0) errors.push(`levels[${i}]: ${level.id} has no Outdoor Space`);
    if (outdoor.length > 1) {
      const ids = outdoor.map((s) => s.id).join(", ");
      errors.push(`levels[${i}]: ${level.id} has ${outdoor.length} Outdoor Spaces (${ids})`);
    }
  });
  plan.circuits.forEach((circuit, i) => {
    const order = circuit.lockedOrder;
    if (order === undefined) return;
    const at = `circuits[${i}].lockedOrder`;
    for (const id of repeated(order.boxIds)) errors.push(`${at}.boxIds: ${id} is listed twice`);
    for (const id of repeated(order.chains.flatMap((c) => c.deviceIds)))
      errors.push(`${at}.chains: ${id} is in the chains twice`);
    order.chains.forEach(({ boxId }, j) => {
      if (!order.boxIds.includes(boxId))
        errors.push(`${at}.chains[${j}].boxId: ${boxId} is not in the box order`);
    });
  });
  const outputOf = new Map<string, string>();
  plan.switchedOutputs.forEach((output, i) => {
    output.switches.forEach(({ deviceId, gang }, j) => {
      const key = `${deviceId} gang ${gang}`;
      const other = outputOf.get(key);
      if (other === undefined) outputOf.set(key, output.id);
      else errors.push(`switchedOutputs[${i}].switches[${j}]: ${key} is on ${other} too`);
    });
  });
  return errors;
}

/** The values that occur more than once, each named once, in order of their second occurrence. */
function repeated(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const twice = new Set<string>();
  for (const v of values) (seen.has(v) ? twice : seen).add(v);
  return [...twice];
}
