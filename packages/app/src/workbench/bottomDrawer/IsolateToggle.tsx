import { Target02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Toggle } from "@/components/ui/toggle";
import { t } from "../../messages/t.ts";
import { useSession } from "../../session/store.ts";
import { Tip } from "../../ui/Tip.tsx";
import { isolateCandidate, isolatedRoom } from "../isolate.ts";
import { layoutStore, useLayout } from "../layoutStore.ts";

/**
 * Isolate: on the selected room, or the selected device's room. In 2D everything outside it goes
 * under a veil, in 3D the camera frames it and the rest fades. Pressed again, the whole plan is
 * back. The Supply path ticket adds its ▴ menu (Supply path | Room) beside this toggle.
 */
export function IsolateToggle() {
  const plan = useSession((s) => s.plan);
  const selection = useSession((s) => s.selection);
  const target = useLayout((s) => s.isolate);
  if (plan === null) return null;
  const isolated = isolatedRoom(plan, target);
  const candidate = isolateCandidate(plan, selection);
  const label =
    isolated !== undefined
      ? t("isolate.isolated", { room: isolated.name })
      : candidate !== undefined
        ? t("isolate.room", { room: candidate.name })
        : t("isolate.label");
  const tip =
    isolated !== undefined
      ? t("isolate.offTitle")
      : candidate !== undefined
        ? t("isolate.roomTitle", { room: candidate.name })
        : t("isolate.noneTitle");
  const { setIsolate } = layoutStore.getState();
  return (
    <Tip text={tip}>
      {/* A disabled button gets no hover: the span keeps the tooltip. */}
      <span className="inline-flex">
        <Toggle
          variant="outline"
          pressed={isolated !== undefined}
          disabled={isolated === undefined && candidate === undefined}
          onPressedChange={(on) =>
            setIsolate(on && candidate !== undefined ? { kind: "room", spaceId: candidate.id } : null)
          }
        >
          <HugeiconsIcon icon={Target02Icon} strokeWidth={2} />
          {label}
        </Toggle>
      </span>
    </Tip>
  );
}
