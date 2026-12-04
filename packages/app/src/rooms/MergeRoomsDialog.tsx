import { useEffect, useRef, useState } from "react";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Field, FieldLegend, FieldSet } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { regionAreaM2 } from "../canvas/geometry.ts";
import { t } from "../messages/t.ts";
import { useSession } from "../session/store.ts";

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
    <AlertDialog open onOpenChange={(open) => !open && cancel()}>
      <AlertDialogContent initialFocus={first} finalFocus={false}>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("merge.title", { names: listOf(rooms.map((r) => r.name)) })}</AlertDialogTitle>
          <AlertDialogDescription>{t("merge.body")}</AlertDialogDescription>
        </AlertDialogHeader>
        <FieldSet>
          <FieldLegend variant="label" className="text-muted-foreground">
            {t("merge.keep")}
          </FieldLegend>
          <RadioGroup value={kept.id} onValueChange={(id) => setKeepId(id as string)}>
            {rooms.map((room) => {
              const label = t("merge.option", {
                name: room.name,
                area: regionAreaM2(room.polygon).toFixed(1),
              });
              return (
                <Field key={room.id} orientation="horizontal">
                  <RadioGroupItem id={`merge-keep-${room.id}`} value={room.id} />
                  <Label htmlFor={`merge-keep-${room.id}`} className="tabular-nums">
                    {label}
                  </Label>
                </Field>
              );
            })}
          </RadioGroup>
        </FieldSet>
        <p className="m-0">{devicesText}</p>
        <AlertDialogFooter>
          <Button variant="outline" onClick={cancel}>
            {t("merge.cancel")}
          </Button>
          <Button ref={first} onClick={() => confirm(kept.id)}>
            {t("merge.confirm")}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
