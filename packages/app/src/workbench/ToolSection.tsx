import { currentPlatform, displayKeys, BINDINGS } from "../keymap/registry.ts";
import { t } from "../messages/t.ts";
import { useSession } from "../session/store.ts";
import { useToolHint } from "../tools/useToolHint.ts";
import styles from "./Inspector.module.css";

/** The active tool, its key and what it does. */
export function ToolSection() {
  const mode = useSession((s) => s.mode);
  const tool = useSession((s) => s.tool);
  const hint = useToolHint();
  const binding = BINDINGS.find((b) => b.tool === tool && b.modes.includes(mode));

  return (
    <section className={styles.panel} aria-label={t(`tool.${tool}`)}>
      <div className={styles.head}>
        <h2>{t(`tool.${tool}`)}</h2>
        <span className={styles.muted}>
          {t("inspector.tool")}
          {binding !== undefined && (
            <>
              {" "}
              <kbd>{displayKeys(binding, currentPlatform())}</kbd>
            </>
          )}
        </span>
      </div>
      <p className={styles.muted}>{t(hint)}</p>
    </section>
  );
}
