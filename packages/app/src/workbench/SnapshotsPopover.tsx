import { useEffect, useState, type FormEvent } from "react";
import { t } from "../messages/t.ts";
import { changedSinceSnapshot, useSession } from "../session/store.ts";
import { formatSnapshotDate, nextSnapshotName, snapshotRows } from "../snapshots/rows.ts";
import { Button } from "../ui/Button.tsx";
import { Menu } from "../ui/Menu.tsx";
import styles from "./SnapshotsPopover.module.css";

/** The top bar's Snapshots button: save a Snapshot, see the tree newest first, restore one. */
export function SnapshotsPopover() {
  return (
    <Menu label={t("bar.snapshots")} trigger={t("bar.snapshots")} kind="dialog" align="end">
      {() => <SnapshotsPanel />}
    </Menu>
  );
}

function SnapshotsPanel() {
  const plan = useSession((s) => s.plan);
  const snapshots = useSession((s) => s.snapshots);
  const changed = useSession(changedSinceSnapshot);
  const refresh = useSession((s) => s.refreshSnapshots);
  const takeSnapshot = useSession((s) => s.takeSnapshot);
  const restoreSnapshot = useSession((s) => s.restoreSnapshot);
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  if (plan === null) return null;
  const rows = snapshotRows(snapshots, plan.lastSnapshotId);

  const onSave = async (e: FormEvent) => {
    e.preventDefault();
    const failure = await takeSnapshot(draft ?? nextSnapshotName(snapshots));
    setError(failure);
    if (failure === null) setDraft(null);
  };
  const onRestore = async (id: string, name: string) => {
    if (!window.confirm(t("snapshots.restoreConfirm", { name }))) return;
    setError(await restoreSnapshot(id));
  };

  return (
    <div className={styles.popover}>
      <form className={styles.save} onSubmit={onSave}>
        <input
          type="text"
          autoComplete="off"
          className={styles.name}
          aria-label={t("snapshots.name")}
          value={draft ?? nextSnapshotName(snapshots)}
          onChange={(e) => setDraft(e.target.value)}
          onFocus={(e) => e.target.select()}
        />
        <Button type="submit">{t("snapshots.save")}</Button>
      </form>
      {error !== null && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
      {rows.length === 0 ? (
        <p className={styles.empty}>{t("snapshots.empty")}</p>
      ) : (
        <ul className={styles.list}>
          {rows.map(({ info, parentName, here }) => (
            <li key={info.id} className={styles.row}>
              <span>
                <span className={styles.title}>
                  {info.name}
                  {parentName !== null && <span className={styles.parent}> ← {parentName}</span>}
                </span>
                <span className={styles.meta}>
                  {formatSnapshotDate(info.createdAt)}
                  {here && (
                    <span className={styles.here}>
                      , {t(changed ? "snapshots.hereChanged" : "snapshots.here")}
                    </span>
                  )}
                </span>
              </span>
              <Button
                variant="link"
                aria-label={t("snapshots.restoreName", { name: info.name })}
                onClick={() => void onRestore(info.id, info.name)}
              >
                {t("snapshots.restore")}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
