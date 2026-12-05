import type { ToolId } from "../keymap/registry.ts";
import { sessionStore } from "../session/store.ts";
import { areaTool } from "./atticAreas/areaTool.ts";
import { boxTool } from "./box/boxTool.ts";
import { deviceTool } from "./device/deviceTool.ts";
import { dividerTool } from "./divider/dividerTool.ts";
import { eaveTool } from "./eave/eaveTool.ts";
import { openingTool } from "./opening/openingTool.ts";
import { rectangleTool } from "./rectangle/rectangleTool.ts";
import { roomTool } from "./room/roomTool.ts";
import { selectTool } from "./selectTool.ts";
import type { CanvasTool } from "./types.ts";
import { wallFaceTool } from "./wallFace/wallFaceTool.ts";

/**
 * The tools that work on the canvas, by ToolId. A tool missing here does nothing on the canvas
 * yet; its ticket adds it (see `types.ts`). Pan is the canvas's own.
 */
/** Select and Pan only look at the plan; every other tool draws (and opens the Inspector, and the plan). */
export const isDrawingTool = (tool: ToolId): boolean => tool !== "select" && tool !== "pan";

export const CANVAS_TOOLS: Partial<Record<ToolId, CanvasTool>> = {
  select: selectTool,
  wallFace: wallFaceTool,
  eave: eaveTool,
  opening: openingTool,
  room: roomTool,
  trunk: areaTool("trunk"),
  avoid: areaTool("avoid"),
  keepOut: areaTool("keep-out"),
  divider: dividerTool,
  rectangle: rectangleTool,
  device: deviceTool,
  box: boxTool,
};

/**
 * Reset the armed tool whenever what it draws on changes: another tool, Level, mode or project.
 * Returns the function that stops this, which also resets the armed tool (the canvas is gone).
 */
export function resetToolsOnChange(): () => void {
  const unsubscribe = sessionStore.subscribe((now, before) => {
    const changed =
      now.tool !== before.tool ||
      now.activeLevelId !== before.activeLevelId ||
      now.mode !== before.mode ||
      now.project !== before.project;
    if (changed) CANVAS_TOOLS[before.tool]?.reset?.();
  });
  return () => {
    unsubscribe();
    CANVAS_TOOLS[sessionStore.getState().tool]?.reset?.();
  };
}
