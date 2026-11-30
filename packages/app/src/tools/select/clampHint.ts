import { clampedOnFaces, type Plan } from "@wirepath/engine";
import { t } from "../../messages/t.ts";
import { toolStatus } from "../status.ts";

/**
 * After a geometry edit (corner drag, face move, a typed length, direction or thickness): when it
 * pulled Openings or wall devices back onto a face that got too short for them, say so once in the
 * status bar. It is not a Warning; the next action clears it.
 */
export function reportClamps(before: Plan | null, after: Plan | null): void {
  if (before === null || after === null || before === after) return;
  if (clampedOnFaces(before, after).length > 0) toolStatus.getState().setNotice(t("status.clampedOnFace"));
}
