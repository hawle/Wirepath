import { Fragment } from "react";
import { currentPlatform, displayKeys, railGroups } from "../keymap/registry.ts";
import { t } from "../messages/t.ts";
import { useSession } from "../session/store.ts";
import styles from "./ToolRail.module.css";
import { ToolIcon } from "./ToolIcon.tsx";

/** The tools of the current mode, each with its key from the keymap registry. */
export function ToolRail() {
  const mode = useSession((s) => s.mode);
  const active = useSession((s) => s.tool);
  const setTool = useSession((s) => s.setTool);
  const platform = currentPlatform();

  return (
    <nav className={styles.rail} aria-label={t("rail.label")}>
      {railGroups(mode).map((group, i) => (
        <Fragment key={i}>
          {i > 0 && <hr />}
          {group.map((binding) => {
            const tool = binding.tool!;
            const name = t(`tool.${tool}`);
            const keys = displayKeys(binding, platform);
            return (
              <button
                key={binding.id}
                type="button"
                className={styles.tool}
                aria-label={name}
                aria-keyshortcuts={keys}
                aria-pressed={active === tool}
                title={`${name} (${keys})`}
                onClick={() => setTool(tool)}
              >
                <span className={styles.key} aria-hidden="true">
                  {keys}
                </span>
                <ToolIcon tool={tool} />
                <span aria-hidden="true">{name}</span>
              </button>
            );
          })}
        </Fragment>
      ))}
    </nav>
  );
}
