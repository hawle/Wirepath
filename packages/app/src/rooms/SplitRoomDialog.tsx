import { useEffect, useRef } from "react";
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
    <AlertDialog open onOpenChange={(next) => !next && cancel()}>
      <AlertDialogContent initialFocus={first} finalFocus={false}>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("split.title", { name: split.name })}</AlertDialogTitle>
          <AlertDialogDescription>{t("split.body", { name: split.name })}</AlertDialogDescription>
        </AlertDialogHeader>
        <FieldSet>
          <FieldLegend variant="label" className="text-muted-foreground">
            {t("split.keep", { name: split.name })}
          </FieldLegend>
          <RadioGroup value={String(split.keep)} onValueChange={(i) => choose(Number(i))}>
            {split.parts.map((part, i) => (
              <Field key={i} orientation="horizontal">
                <RadioGroupItem id={`split-keep-${i}`} value={String(i)} />
                <Label htmlFor={`split-keep-${i}`} className="tabular-nums">
                  {optionLabel(i, regionAreaM2(part.region).toFixed(1))}
                </Label>
              </Field>
            ))}
          </RadioGroup>
        </FieldSet>
        <AlertDialogFooter>
          <Button variant="outline" onClick={cancel}>
            {t("split.cancel")}
          </Button>
          <Button
            ref={first}
            onClick={() => {
              const made = confirm();
              if (made !== null) roomInspector.getState().focusTypeOf(made);
            }}
          >
            {t("split.confirm")}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
