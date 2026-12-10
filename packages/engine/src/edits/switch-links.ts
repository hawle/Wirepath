import { nextId } from "../ids.ts";
import type { Plan } from "../schema.ts";

type SwitchedOutput = Plan["switchedOutputs"][number];
import { ADD_SWITCH_HEIGHT_MM, addSwitchSpot, switchGangs } from "../switch-links.ts";
import { deviceEdits } from "./devices.ts";
import { EditError, type EditHandlers } from "./common.ts";

/*
 * The user's switch links (PRD #172 stories 16 and 18). A link the user sets is locked: the
 * topology (run by `applyEdit` after each of these) keeps it and puts the switch on the Circuit
 * of the lights it turns on.
 */

const kindOf = (plan: Plan, deviceId: string) => {
  const device = plan.devices.find((d) => d.id === deviceId);
  return device === undefined ? undefined : plan.catalog.deviceTypes.find((t) => t.id === device.type)?.kind;
};

const sameSet = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((id) => b.includes(id));

/** The Plan with one gang locked to exactly these lights (none: it controls no light). */
function setLink(plan: Plan, deviceId: string, gang: number, lightIds: readonly string[]): Plan {
  const device = plan.devices.find((d) => d.id === deviceId);
  if (device === undefined || kindOf(plan, deviceId) !== "switch")
    throw new EditError(`${deviceId} is not a switch`);
  if (!Number.isInteger(gang) || gang < 1 || gang > switchGangs(plan, device))
    throw new EditError(`the switch has no gang ${gang}`);
  for (const id of lightIds) if (kindOf(plan, id) !== "light") throw new EditError(`${id} is not a light`);
  const lights = [...new Set(lightIds)];
  const isGang = (s: SwitchedOutput["switches"][number]) => s.deviceId === deviceId && s.gang === gang;
  const counters = { ...plan.counters };
  // Take the gang off every output; an output left with no switch goes.
  let outputs = plan.switchedOutputs.flatMap((o): SwitchedOutput[] => {
    if (!o.switches.some(isGang)) return [o];
    const switches = o.switches.filter((s) => !isGang(s));
    return switches.length === 0 ? [] : [{ ...o, switches }];
  });
  // An output (proposed or locked) that turns on exactly these lights: the gang joins it, two-way,
  // and the whole output is locked, so the lights stay on one output switched from both places.
  const twin = lights.length === 0 ? undefined : outputs.find((o) => sameSet(o.lightIds, lights));
  if (twin !== undefined) {
    outputs = outputs.map((o) =>
      o === twin ? { ...o, switches: [...o.switches, { deviceId, gang }], locked: true } : o,
    );
  } else {
    const holder = plan.circuits.find((c) => c.deviceIds.includes(lights[0] ?? deviceId));
    outputs = [
      ...outputs,
      {
        id: nextId(counters, "switched-output"),
        circuitId: holder?.id ?? plan.circuits[0]?.id ?? "",
        lightIds: lights,
        switches: [{ deviceId, gang }],
        mode: "travelers",
        locked: true,
      },
    ];
  }
  return { ...plan, counters, switchedOutputs: outputs };
}

export const switchLinkEdits = {
  /** Pin a switch gang to the lights it turns on, in any room; no lights: it controls no light. */
  setSwitchLink(
    plan: Plan,
    { deviceId, gang, lightIds }: { deviceId: string; gang: number; lightIds: string[] },
  ): Plan {
    return setLink(plan, deviceId, gang, lightIds);
  },

  /**
   * Switch an output's lights by Impulse relay (its switches become pushbuttons) or back to
   * Travelers. No UI sets it in Milestone 5; the test hook does.
   */
  setSwitchedOutputMode(
    plan: Plan,
    { outputId, mode }: { outputId: string; mode: SwitchedOutput["mode"] },
  ): Plan {
    const output = plan.switchedOutputs.find((o) => o.id === outputId);
    if (output === undefined) throw new EditError(`switched output ${outputId} does not exist`);
    if (output.mode === mode) return plan;
    const next = { ...output, mode };
    return { ...plan, switchedOutputs: plan.switchedOutputs.map((o) => (o === output ? next : o)) };
  },

  /**
   * Add switch: a wall switch for a light, 1050 mm high, where `addSwitchSpot` says (beside the
   * room's door, else the wall nearest the entrance; an outdoor light's goes inside beside the
   * entrance). In the light's room gang 1 links to the room's lights by itself; in another room
   * (an outdoor light) it is locked to that light alone.
   */
  addSwitch(plan: Plan, { lightId }: { lightId: string }): Plan {
    if (kindOf(plan, lightId) !== "light") throw new EditError(`${lightId} is not a light`);
    const spot = addSwitchSpot(plan, lightId);
    if (spot === null) throw new EditError("no free wall for a switch");
    const type = plan.catalog.deviceTypes.find((t) => t.kind === "switch" && t.mounts.includes("wall"));
    if (type === undefined) throw new EditError("the catalog has no wall switch");
    const next = deviceEdits.addDevice(plan, {
      deviceType: type.id,
      mount: "wall",
      wallFaceId: spot.wallFaceId,
      offsetMm: spot.offsetMm,
      heightMm: ADD_SWITCH_HEIGHT_MM,
    });
    const added = next.devices.at(-1)!;
    const light = plan.devices.find((d) => d.id === lightId)!;
    return added.spaceId === light.spaceId ? next : setLink(next, added.id, 1, [lightId]);
  },
} satisfies EditHandlers;
