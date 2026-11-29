import { defaultCatalog, defaultRuleSet } from "./defaults.ts";
import { FLOORPLAN_BASE64 } from "./sample-image.ts";
import { SAMPLE_INPUT } from "./sample-input.ts";
import { Plan } from "./schema.ts";
import { serializePlan } from "./serialize.ts";

export interface SampleFile {
  /** Path relative to the project folder root. */
  path: string;
  content: Uint8Array;
}

const encoder = new TextEncoder();

function decodeBase64(base64: string): Uint8Array {
  const binary = atob(base64);
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

/**
 * The files of the sample project (the house of the example floor plan): `plan.json` and the
 * floor plan image it references. Pure and free of file system access; write the files into a
 * Folder to get a project.
 */
export function sampleProjectFiles(): SampleFile[] {
  const plan = Plan.parse({
    ...structuredClone(SAMPLE_INPUT),
    catalog: defaultCatalog(),
    ruleSet: defaultRuleSet(),
  });
  return [
    { path: "plan.json", content: encoder.encode(serializePlan(plan)) },
    { path: plan.underlay!.file, content: decodeBase64(FLOORPLAN_BASE64) },
  ];
}
