import { useEffect, useRef } from "react";
import { regionAreaM2 } from "../canvas/geometry.ts";
import { t } from "../messages/t.ts";
import { useSession } from "../session/store.ts";
import fields from "../ui/Field.module.css";
import { TextInput } from "../ui/TextInput.tsx";
import styles from "../workbench/Inspector.module.css";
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
    <section className={styles.panel} aria-label={t("inspector.room")}>
      <div className={styles.head}>
        <h2>{room.name}</h2>
        <span className={styles.muted}>{t("inspector.room")}</span>
      </div>
      <div className={styles.stack}>
        <div className={fields.field}>
          <label htmlFor="room-type">{t("inspector.roomType")}</label>
          <select
            ref={picker}
            id="room-type"
            className={fields.input}
            value={room.roomType}
            onChange={(e) => {
              const edit = roomTypeEdit(plan, room.id, e.target.value as (typeof ROOM_TYPES)[number]);
              if (edit !== null) applyEdit(edit);
            }}
          >
            {ROOM_TYPES.map((type) => (
              <option key={type} value={type}>
                {roomTypeLabel(type)}
              </option>
            ))}
          </select>
        </div>
        <div className={fields.field}>
          <label htmlFor="room-name">{t("inspector.name")}</label>
          <TextInput
            id="room-name"
            label={t("inspector.name")}
            value={room.name}
            onCommit={(name) =>
              applyEdit({ type: "setRoomTypeAndName", spaceId: room.id, roomType: room.roomType, name })
            }
          />
        </div>
        <dl className={styles.fields}>
          <dt>{t("inspector.area")}</dt>
          <dd>{t("canvas.roomArea", { area: regionAreaM2(room.polygon).toFixed(1) })}</dd>
        </dl>
      </div>
    </section>
  );
}
