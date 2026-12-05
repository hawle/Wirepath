import { useEffect, useRef } from "react";
import { InspectorFacts, InspectorPanel, InspectorRow, Muted } from "@/components/inspector";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { regionAreaM2 } from "../canvas/geometry.ts";
import type { WallZoneMode } from "@wirepath/engine";
import { t } from "../messages/t.ts";
import { WALL_ZONE_MODES, wallZoneLabel } from "../routing/RoutingSettingsDialog.tsx";
import { useSession } from "../session/store.ts";
import { TextInput } from "../ui/TextInput.tsx";
import { ROOM_TYPES, roomTypeEdit, roomTypeLabel } from "./naming.ts";
import { roomInspector, useRoomInspector } from "./roomInspector.ts";

/**
 * A selected room in the inspector: its Room type picker (focused right after the Room tool made
 * the room), its name and its area. Picking a type renames a suggested name to fit.
 */
export function RoomSection({ spaceId }: { spaceId: string }) {
  const plan = useSession((s) => s.plan);
  const applyEdit = useSession((s) => s.applyEdit);
  const focusTypeFor = useRoomInspector((s) => s.focusTypeFor);
  const picker = useRef<HTMLSelectElement>(null);

  useEffect(() => {
    if (focusTypeFor !== spaceId) return;
    picker.current?.focus();
    roomInspector.getState().focusTypeOf(null);
  }, [focusTypeFor, spaceId]);

  const room = plan?.spaces.find((s) => s.id === spaceId);
  if (plan === null || room === undefined || room.kind !== "room") return null;

  return (
    <InspectorPanel
      aria-label={t("inspector.room")}
      title={room.name}
      action={<Muted>{t("inspector.room")}</Muted>}
    >
      <InspectorRow label={t("inspector.roomType")} htmlFor="room-type">
        {/* A native select: the type picker takes the focus right after the Room tool, and keeps the platform's keyboard typing. */}
        <NativeSelect
          ref={picker}
          id="room-type"
          className="w-full"
          value={room.roomType}
          onChange={(e) => {
            const edit = roomTypeEdit(plan, room.id, e.target.value as (typeof ROOM_TYPES)[number]);
            if (edit !== null) applyEdit(edit);
          }}
        >
          {ROOM_TYPES.map((type) => (
            <NativeSelectOption key={type} value={type}>
              {roomTypeLabel(type)}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </InspectorRow>
      <InspectorRow label={t("inspector.name")} htmlFor="room-name">
        <TextInput
          id="room-name"
          label={t("inspector.name")}
          value={room.name}
          onCommit={(name) =>
            applyEdit({ type: "setRoomTypeAndName", spaceId: room.id, roomType: room.roomType, name })
          }
        />
      </InspectorRow>
      <InspectorRow label={t("inspector.wallZones")} htmlFor="room-wall-zones">
        <NativeSelect
          id="room-wall-zones"
          className="w-full"
          value={room.wallZoneMode ?? ""}
          onChange={(e) =>
            applyEdit({
              type: "setRoomWallZoneMode",
              spaceId: room.id,
              mode: e.target.value === "" ? null : (e.target.value as WallZoneMode),
            })
          }
        >
          <NativeSelectOption value="">
            {t("wallZone.projectDefault", { mode: wallZoneLabel(plan.preferences.wallZoneDefault) })}
          </NativeSelectOption>
          {WALL_ZONE_MODES.map((mode) => (
            <NativeSelectOption key={mode} value={mode}>
              {wallZoneLabel(mode)}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </InspectorRow>
      <InspectorFacts>
        <dt>{t("inspector.area")}</dt>
        <dd>{t("canvas.roomArea", { area: regionAreaM2(room.polygon).toFixed(1) })}</dd>
      </InspectorFacts>
    </InspectorPanel>
  );
}
