import { originOffset, type Plan } from "@wirepath/engine";
import { t } from "../messages/t.ts";
import { sessionStore } from "../session/store.ts";
import { imageBounds, placementOf, provisionalPlacement } from "./geometry.ts";
import { describeImage, imageFileName, rememberImage, sniffImage, uniqueImageName } from "./imageFile.ts";
import { underlayStore } from "./underlayStore.ts";

/** What an image gets as opacity when it is first calibrated: faint enough to trace over. */
const FIRST_OPACITY = 0.5;

/** What the file input hands over: a name and its bytes. */
export interface ImageSource {
  readonly name: string;
  arrayBuffer(): Promise<ArrayBuffer>;
}

const session = () => sessionStore.getState();
const underlay = () => underlayStore.getState();

const underlayOf = (plan: Plan | null, levelId: string | null) =>
  plan?.underlays.find((u) => u.levelId === levelId);

/**
 * Load a PNG, JPEG or WebP as the active Level's image. A Level with no image shows it
 * uncalibrated and arms Calibrate: nothing is stored until the first Calibration. A Level that
 * has one gets the file replaced (calibration, placement and opacity stay) and Calibrate armed.
 * Returns an error message to show, or null.
 */
export async function loadImage(source: ImageSource): Promise<string | null> {
  const { project, plan, activeLevelId: levelId } = session();
  if (project === null || plan === null || levelId === null) return null;

  const bytes = new Uint8Array(await source.arrayBuffer());
  const mime = sniffImage(bytes);
  if (mime === null) return t("underlay.errorType");
  let info;
  try {
    info = await describeImage(bytes, mime);
  } catch (e) {
    return t("underlay.errorRead", { reason: e instanceof Error ? e.message : String(e) });
  }

  const existing = underlayOf(plan, levelId);
  if (existing !== undefined) {
    const file = await uniqueImageName(project, imageFileName(source.name, mime), bytes);
    await project.storeImage({ name: file, bytes });
    rememberImage(project, file, info);
    const refused = session().applyEdit({ type: "setUnderlay", underlay: { ...existing, file } });
    if (refused !== null) return refused;
  } else {
    underlay().setPending({ levelId, name: source.name, bytes, mime, info });
    session().fitTo(imageBounds(provisionalPlacement(info.width), info.width, info.height));
  }
  session().setTool("calibrate");
  return null;
}

/** Throw the uncalibrated image away. */
export function discardPending(): void {
  underlay().setPending(null);
}

/**
 * Apply the drawn Calibration edge with the length the user typed. The first Calibration of an
 * image stores the file and puts point A on the plan origin; a later one recalibrates, scaling
 * the plan with the image or keeping it. One undo step. Returns a refusal message or null.
 */
export async function applyCalibration(lengthMm: number, scalePlan: boolean): Promise<string | null> {
  const { project, plan, activeLevelId: levelId } = session();
  const { pending, draft } = underlay();
  if (project === null || plan === null || levelId === null || draft.calibration === null) return null;
  const calibration = { pointA: draft.calibration.a, pointB: draft.calibration.b, realLengthMm: lengthMm };

  const existing = underlayOf(plan, levelId);
  if (existing === undefined) {
    if (pending === null || pending.levelId !== levelId) return null;
    const file = await uniqueImageName(project, imageFileName(pending.name, pending.mime), pending.bytes);
    await project.storeImage({ name: file, bytes: pending.bytes });
    rememberImage(project, file, pending.info);
    const refused = session().applyEdit({
      type: "setUnderlay",
      underlay: { levelId, file, calibration, offset: originOffset(calibration), opacity: FIRST_OPACITY },
    });
    if (refused !== null) return refused;
    underlay().setPending(null);
    const placed = underlayOf(session().plan, levelId);
    if (placed !== undefined) {
      session().fitTo(imageBounds(placementOf(placed), pending.info.width, pending.info.height));
    }
    return null;
  }

  const refused = session().applyEdit({ type: "calibrateUnderlay", levelId, calibration, scalePlan });
  if (refused === null) underlay().setDraft("calibration", null);
  return refused;
}

/** Apply the drawn check edge with the length typed for it. */
export function applyCheck(lengthMm: number): string | null {
  const { activeLevelId: levelId } = session();
  const edge = underlay().draft.check;
  if (levelId === null || edge === null) return null;
  const refused = session().applyEdit({
    type: "setCheckMeasurement",
    levelId,
    measurement: { pointA: edge.a, pointB: edge.b, realLengthMm: lengthMm },
  });
  if (refused === null) underlay().setDraft("check", null);
  return refused;
}

/** Take the check measurement away. */
export function removeCheck(): string | null {
  const { activeLevelId: levelId } = session();
  if (levelId === null) return null;
  return session().applyEdit({ type: "setCheckMeasurement", levelId, measurement: null });
}

/** Take the image away; what was traced on it stays. */
export function removeImage(): string | null {
  const { activeLevelId: levelId } = session();
  if (levelId === null) return null;
  underlay().setMoveImage(false);
  return session().applyEdit({ type: "removeUnderlay", levelId });
}

/** Set the active Level's Alignment point to an image pixel, or clear it with null. */
export function setAlignmentPoint(point: { x: number; y: number } | null): string | null {
  const { activeLevelId: levelId } = session();
  if (levelId === null) return null;
  underlay().setAligning(false);
  return session().applyEdit({ type: "setAlignmentPoint", levelId, point });
}

/** Move the active Level's image so its Alignment point lands on the ground Level's. Only the image moves. */
export function alignToGround(): string | null {
  const { activeLevelId: levelId } = session();
  if (levelId === null) return null;
  return session().applyEdit({ type: "alignUnderlay", levelId });
}

/**
 * What stops Align to ground Level for a Level: "ground" when it is the ground Level itself (the
 * button is absent), "own" or "reference" when that Level's or the ground Level's image has no
 * Alignment point (the button is disabled with that reason), null when it can run.
 */
export function alignBlocker(plan: Plan, levelId: string): "ground" | "own" | "reference" | null {
  const ground = plan.levels.reduce((low, l) => (l.elevationMm < low.elevationMm ? l : low));
  if (ground.id === levelId) return "ground";
  if (underlayOf(plan, levelId)?.alignmentPoint === undefined) return "own";
  if (underlayOf(plan, ground.id)?.alignmentPoint === undefined) return "reference";
  return null;
}
