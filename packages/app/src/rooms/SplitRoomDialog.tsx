import { useEffect, useRef } from "react";
import { regionAreaM2 } from "../canvas/geometry.ts";
import { t } from "../messages/t.ts";
import { useSession } from "../session/store.ts";
import { Button } from "../ui/Button.tsx";
import styles from "./MergeRoomsDialog.module.css";
import { roomInspector } from "./roomInspector.ts";

/**
 * A Room divider the user drew cuts a room: which part keeps the room's name, type and devices,
 * the larger one preselected so Enter accepts what the engine does by default. The parts are
 * highlighted on the plan (DividerOverlay). Split makes the divider as one undo step and opens the
 * Room type picker of the first new room; Cancel (or Esc) reverts the whole gesture. The session
 * holds the open gesture meanwhile (`pendingSplit`).
 */
export function SplitRoomDialog() {
  const split = useSession((s) => s.pendingSplit);
  const choose = useSession((s) => s.setSplitKeep);
  const confirm = useSession((s) => s.confirmSplit);
  const cancel = useSession((s) => s.cancelSplit);
  const first = useRef<HTMLButtonElement>(null);

  const open = split !== null;
  useEffect(() => {
    if (!open) return;
    const focus = () => first.current?.focus();
    focus();
    // The divider's last click opened the dialog on press; the page takes the focus on release.
    window.addEventListener("pointerup", focus, { once: true, capture: true });
    return () => window.removeEventListener("pointerup", focus, { capture: true });
  }, [open]);

  if (split === null) return null;
  const optionLabel = (i: number, area: string) =>
    i === 0
      ? t("split.largest", { area })
      : split.parts.length === 2
        ? t("split.smaller", { area })
        : t("split.part", { number: String(i + 1), area });

  return (
    <div className={styles.backdrop}>
      <div className={styles.dialog} role="alertdialog" aria-modal="true" aria-labelledby="split-room-title">
        <h1 id="split-room-title">{t("split.title", { name: split.name })}</h1>
        <p>{t("split.body", { name: split.name })}</p>
        <fieldset className={styles.choices}>
          <legend>{t("split.keep", { name: split.name })}</legend>
          {split.parts.map((part, i) => (
            <label key={i} className={styles.choice}>
              <input type="radio" name="split-keep" checked={i === split.keep} onChange={() => choose(i)} />
              {optionLabel(i, regionAreaM2(part.region).toFixed(1))}
            </label>
          ))}
        </fieldset>
        <div className={styles.actions}>
          <Button
            ref={first}
            onClick={() => {
              const made = confirm();
              if (made !== null) roomInspector.getState().focusTypeOf(made);
            }}
          >
            {t("split.confirm")}
          </Button>
          <Button variant="line" onClick={cancel}>
            {t("split.cancel")}
          </Button>
        </div>
      </div>
    </div>
  );
}
