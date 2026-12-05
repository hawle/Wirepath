import { t } from "../../messages/t.ts";
import { sessionStore } from "../../session/store.ts";
import { toolStatus } from "../status.ts";
import type { CanvasTool, ToolPointer } from "../types.ts";
import { BoxOverlay } from "./BoxOverlay.tsx";
import { BOX_SNAP_PX, boxPlacement } from "./placement.ts";
import { boxDraft, EMPTY_BOX_DRAFT } from "./state.ts";

const session = () => sessionStore.getState();
const status = () => toolStatus.getState();

const placementUnder = (pointer: ToolPointer) => {
  const { plan, activeLevelId } = session();
  if (plan === null || activeLevelId === null) return null;
  return boxPlacement(plan, activeLevelId, pointer.point, BOX_SNAP_PX / pointer.scale);
};

/**
 * The Box tool (PRD #172 story 20): a click places a Room junction box of your own, in the room
 * under the click or outdoors beside an exterior Wall. The devices of that Space with its
 * cross-section join it instead of the proposed box. One undo step per click; the tool stays armed.
 */
export const boxTool: CanvasTool = {
  pointerMove(pointer) {
    boxDraft.setState({ ghost: placementUnder(pointer) });
  },
  pointerDown(pointer) {
    const placement = placementUnder(pointer);
    if (placement === null) {
      status().setRefusal(t("status.boxNowhere"));
      return;
    }
    const refusal = session().applyEdit({ type: "addBox", ...placement });
    boxDraft.setState(EMPTY_BOX_DRAFT);
    status().setRefusal(refusal);
  },
  reset() {
    boxDraft.setState(EMPTY_BOX_DRAFT);
    status().clear();
  },
  cursor: "crosshair",
  Overlay: BoxOverlay,
};
