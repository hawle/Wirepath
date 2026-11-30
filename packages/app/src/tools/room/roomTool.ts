import { roomAt, roomLoopAt } from "@wirepath/engine";
import { t } from "../../messages/t.ts";
import { makeRoomEdit } from "../../rooms/naming.ts";
import { roomInspector } from "../../rooms/roomInspector.ts";
import { sessionStore } from "../../session/store.ts";
import { toolStatus } from "../status.ts";
import type { CanvasTool, ToolPointer } from "../types.ts";
import { RoomOverlay } from "./RoomOverlay.tsx";
import { roomToolState } from "./roomToolState.ts";

/** The room whose Room type picker takes the focus when the pointer is released. */
let focusOnRelease: string | null = null;

function clear() {
  roomToolState.setState({ freeEnds: [] });
  toolStatus.getState().setRefusal(null);
}

/**
 * The Room tool (M): a click inside a room selects it, inside a Wall band selects the Wall, and
 * inside a closed loop of inner faces and Room dividers makes a room there (one undo step),
 * selects it and opens its Room type picker. Where no loop closes, it says "Not enclosed" and
 * marks the free ends of the lines around the click; nothing changes.
 */
export const roomTool: CanvasTool = {
  cursor: "crosshair",
  pointerDown({ point }: ToolPointer) {
    const session = sessionStore.getState();
    const { plan, activeLevelId: levelId } = session;
    if (plan === null || levelId === null) return;
    clear();

    const room = roomAt(plan, levelId, point);
    if (room !== null) return session.select([{ kind: "space", id: room }]);
    const loop = roomLoopAt(plan, levelId, point);
    if (loop.kind === "wall") return session.select([{ kind: "wall", id: loop.wallId }]);
    if (loop.kind === "open") {
      roomToolState.setState({ freeEnds: loop.freeEnds });
      toolStatus.getState().setRefusal(t("status.notEnclosed"));
      return;
    }

    const before = new Set(plan.spaces.map((s) => s.id));
    const refusal = session.applyEdit(makeRoomEdit(plan, levelId, point));
    if (refusal !== null) return toolStatus.getState().setRefusal(refusal);
    const made = sessionStore.getState().plan?.spaces.find((s) => !before.has(s.id));
    if (made === undefined) return;
    session.select([{ kind: "space", id: made.id }]);
    // A press on the canvas moves the focus to the page after it; the picker takes it on release.
    focusOnRelease = made.id;
  },
  pointerUp() {
    if (focusOnRelease !== null) roomInspector.getState().focusTypeOf(focusOnRelease);
    focusOnRelease = null;
  },
  reset() {
    focusOnRelease = null;
    clear();
  },
  Overlay: RoomOverlay,
};
