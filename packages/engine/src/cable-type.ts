import type { Catalog } from "./schema.ts";

/**
 * The catalog cable type a new Cable gets until core counts are worked out: a 3-core of the
 * Circuit's cross-section, or a 5-core for a 3-phase device. Routing ignores it. Undefined when the
 * catalog has no such cable; with several, the first in catalog order.
 */
export function placeholderCableType(
  catalog: Catalog,
  { crossSectionMm2, phases }: { crossSectionMm2: number; phases: 1 | 3 },
): string | undefined {
  const cores = phases === 3 ? 5 : 3;
  return catalog.cableTypes.find((t) => t.cores === cores && t.crossSectionMm2 === crossSectionMm2)?.id;
}
