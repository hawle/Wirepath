import { createMemoryFolder, openProject, sampleProjectFiles, type Project } from "@wirepath/engine";
import sampleV1 from "../../../engine/test/fixtures/sample-v1.json?raw";

/**
 * The Milestone 1 sample project, upgraded on open: the frozen v1 file, with the floor plan image
 * the shipped sample also uses. Its numbers never change (a 14.7 m edge over 630 px, point A at
 * pixel (148, 165) on the plan origin, no check measurement), unlike the shipped sample, so tests
 * of Underlay behaviour that depend on those numbers use this one.
 */
export async function openMilestone1Sample(): Promise<Project> {
  const folder = createMemoryFolder();
  const encoder = new TextEncoder();
  await folder.write("plan.json", encoder.encode(sampleV1));
  const image = sampleProjectFiles().find((f) => f.path !== "plan.json")!;
  await folder.write("floorplan.jpg", image.content);
  return openProject(folder);
}
