import type { Plan } from "@wirepath/engine";

type Device = Plan["devices"][number];

/** What the app calls each device: its type name, numbered within its room when there are several. */
export function deviceNames(plan: Plan): Map<string, string> {
  const out = new Map<string, string>();
  const typeName = (d: Device) => plan.catalog.deviceTypes.find((x) => x.id === d.type)?.name ?? "";
  const kinds = new Map<string, Device[]>();
  for (const d of plan.devices)
    kinds.set(`${d.spaceId}|${d.type}`, [...(kinds.get(`${d.spaceId}|${d.type}`) ?? []), d]);
  for (const same of kinds.values())
    same.forEach((d, i) => out.set(d.id, same.length === 1 ? typeName(d) : `${typeName(d)} ${i + 1}`));
  return out;
}
