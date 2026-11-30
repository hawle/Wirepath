import { useStore } from "zustand";
import type { MessageKey } from "../messages/t.ts";
import { useSession } from "../session/store.ts";
import { useDividerDraft } from "./divider/draft.ts";
import { wallFaceDraft } from "./wallFace/draft.ts";
import { useWallFaceOptions } from "./wallFace/mode.ts";

/**
 * The status-bar hint for the armed tool: `hint.<tool>`, or for the Wall face tool the one for
 * its mode (and, in wall-pair mode, for setting the partner). Says which mode is on.
 */
export function useToolHint(): MessageKey {
  const tool = useSession((s) => s.tool);
  const mode = useWallFaceOptions((s) => s.mode);
  const settingPartner = useStore(wallFaceDraft, (s) => s.corners.length === 2);
  const drawingDivider = useDividerDraft((s) => s.corners.length > 0);
  if (tool === "divider" && drawingDivider) return "hint.divider.drawing";
  if (tool !== "wallFace") return `hint.${tool}`;
  if (mode === "single") return "hint.wallFace.single";
  return settingPartner ? "hint.wallFace.partner" : "hint.wallFace";
}
