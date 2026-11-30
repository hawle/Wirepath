import { useEffect, useRef } from "react";
import { bindingsInGroup, currentPlatform, displayKeys, type BindingGroup } from "../keymap/registry.ts";
import { t } from "../messages/t.ts";
import type { MessageKey } from "../messages/t.ts";
import { useSession } from "../session/store.ts";
import { Button } from "../ui/Button.tsx";
import styles from "./ShortcutSheet.module.css";

const GROUPS: readonly [BindingGroup, MessageKey][] = [
  ["floorTools", "keys.floorTools"],
  ["atticTools", "keys.atticTools"],
  ["drawing", "keys.drawing"],
  ["everywhere", "keys.everywhere"],
];

/** The `?` sheet: every key of the keymap registry, by group. */
export function ShortcutSheet() {
  const open = useSession((s) => s.shortcutsOpen);
  const setOpen = useSession((s) => s.setShortcutsOpen);
  const closeButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (open) closeButton.current?.focus();
  }, [open]);

  if (!open) return null;
  const platform = currentPlatform();

  return (
    <div className={styles.backdrop} data-testid="sheet-backdrop" onClick={() => setOpen(false)}>
      <div
        className={styles.sheet}
        role="dialog"
        aria-modal="true"
        aria-label={t("keys.sheetTitle")}
        onClick={(e) => e.stopPropagation()}
      >
        <div className={styles.head}>
          <h1>{t("keys.sheetTitle")}</h1>
          <Button ref={closeButton} variant="link" onClick={() => setOpen(false)}>
            {t("keys.close")}
          </Button>
        </div>
        <div className={styles.grid}>
          {GROUPS.map(([group, title]) => (
            <section key={group} className={styles.group} aria-label={t(title)}>
              <h3>{t(title)}</h3>
              <ul className={styles.keys}>
                {bindingsInGroup(group).map((binding) => (
                  <li key={binding.id}>
                    <span>
                      <kbd>{displayKeys(binding, platform)}</kbd>
                    </span>
                    <span>{t(binding.label)}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
