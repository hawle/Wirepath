import { useEffect, useState, type FormEvent } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { t } from "../messages/t.ts";
import { changedSinceSnapshot, useSession } from "../session/store.ts";
import { formatSnapshotDate, nextSnapshotName, snapshotRows } from "../snapshots/rows.ts";
import { useEscapeShield } from "../ui/useEscapeShield.ts";

/** The top bar's Snapshots button: save a Snapshot, see the tree newest first, restore one. */
export function SnapshotsPopover() {
  const [open, setOpen] = useState(false);
  useEscapeShield(open, () => setOpen(false));
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<Button variant="ghost" title={t("bar.snapshots")} />}>
        {t("bar.snapshots")}
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-[340px] max-w-[calc(100vw-1.5rem)]"
        aria-label={t("bar.snapshots")}
      >
        <SnapshotsPanel />
      </PopoverContent>
    </Popover>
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
    <div className="flex flex-col gap-2">
      <form className="flex items-center gap-2" onSubmit={onSave}>
        <Input
          type="text"
          autoComplete="off"
          className="min-w-0 flex-1"
          aria-label={t("snapshots.name")}
          value={draft ?? nextSnapshotName(snapshots)}
          onChange={(e) => setDraft(e.target.value)}
          onFocus={(e) => e.target.select()}
        />
        <Button type="submit">{t("snapshots.save")}</Button>
      </form>
      {error !== null && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
      {rows.length === 0 ? (
        <p className="text-xs text-muted-foreground">{t("snapshots.empty")}</p>
      ) : (
        <ScrollArea className="max-h-[50vh]">
          <ul className="flex max-h-[50vh] flex-col">
            {rows.map(({ info, parentName, here }) => (
              <li
                key={info.id}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-md p-1.5 hover:bg-muted"
              >
                <span>
                  <span className="block wrap-anywhere">
                    {info.name}
                    {parentName !== null && <span className="text-muted-foreground"> ← {parentName}</span>}
                  </span>
                  <span className="block text-muted-foreground">
                    {formatSnapshotDate(info.createdAt)}
                    {here && (
                      <>
                        {", "}
                        <Badge variant="secondary">
                          {t(changed ? "snapshots.hereChanged" : "snapshots.here")}
                        </Badge>
                      </>
                    )}
                  </span>
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  aria-label={t("snapshots.restoreName", { name: info.name })}
                  onClick={() => void onRestore(info.id, info.name)}
                >
                  {t("snapshots.restore")}
                </Button>
              </li>
            ))}
          </ul>
        </ScrollArea>
      )}
    </div>
  );
}
