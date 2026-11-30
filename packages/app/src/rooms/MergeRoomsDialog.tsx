import { useEffect, useRef, useState } from "react";
import { regionAreaM2 } from "../canvas/geometry.ts";
import { t } from "../messages/t.ts";
import { useSession } from "../session/store.ts";
import { Button } from "../ui/Button.tsx";
import styles from "./MergeRoomsDialog.module.css";

/** "A and B", "A, B and C". */
function listOf(names: readonly string[]): string {
  if (names.length < 2) return names.join("");
  return t("merge.and", { list: names.slice(0, -1).join(", "), last: names[names.length - 1]! });
}

/**
 * An edit took away the line between rooms (a Room divider or Wall face deleted, a corner
 * dragged until a gap opened): which room to keep, the larger one preselected, and how many
 * devices move. Merge makes the edit and the merge one undo step; Cancel (or Esc) reverts the
 * whole gesture. The session holds the open gesture meanwhile (`pendingMerge`).
 */
export function MergeRoomsDialog() {
  const merge = useSession((s) => s.pendingMerge);
  const plan = useSession((s) => s.plan);
  const confirm = useSession((s) => s.confirmMerge);
  const cancel = useSession((s) => s.cancelMerge);
  const [keepId, setKeepId] = useState<string | null>(null);
  const first = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setKeepId(merge?.spaceIds[0] ?? null);
    if (merge !== null) first.current?.focus();
  }, [merge]);

  if (merge === null || plan === null) return null;
  const rooms = merge.spaceIds.flatMap((id) => {
    const room = plan.spaces.find((s) => s.id === id);
    return room === undefined || room.kind === "outdoor" ? [] : [room];
  });
  const kept = rooms.find((r) => r.id === keepId) ?? rooms[0];
  if (kept === undefined) return null;
  const moving = plan.devices.filter(
    (d) => d.spaceId !== kept.id && merge.spaceIds.includes(d.spaceId),
  ).length;
  const devicesText =
    moving === 0
      ? t("merge.noDevices")
      : moving === 1
        ? t("merge.oneDevice", { name: kept.name })
        : t("merge.devices", { count: moving, name: kept.name });

  return (
    <div className={styles.backdrop}>
      <div className={styles.dialog} role="alertdialog" aria-modal="true" aria-labelledby="merge-rooms-title">
        <h1 id="merge-rooms-title">{t("merge.title", { names: listOf(rooms.map((r) => r.name)) })}</h1>
        <p>{t("merge.body")}</p>
        <fieldset className={styles.choices}>
          <legend>{t("merge.keep")}</legend>
          {rooms.map((room) => (
            <label key={room.id} className={styles.choice}>
              <input
                type="radio"
                name="merge-keep"
                value={room.id}
                checked={room.id === kept.id}
                onChange={() => setKeepId(room.id)}
              />
              {t("merge.option", { name: room.name, area: regionAreaM2(room.polygon).toFixed(1) })}
            </label>
          ))}
        </fieldset>
        <p className={styles.devices}>{devicesText}</p>
        <div className={styles.actions}>
          <Button ref={first} onClick={() => confirm(kept.id)}>
            {t("merge.confirm")}
          </Button>
          <Button variant="line" onClick={cancel}>
            {t("merge.cancel")}
          </Button>
        </div>
      </div>
    </div>
  );
}
