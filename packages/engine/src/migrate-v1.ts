/** Schema v1 (Milestone 1) to v2 (the 2D editor), on raw JSON. */
export function v1ToV2(plan: any): unknown {
  return { ...plan, schemaVersion: 2 };
}
