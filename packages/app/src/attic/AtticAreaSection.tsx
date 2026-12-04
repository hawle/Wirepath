import type { AtticArea } from "@wirepath/engine";
import { InspectorError, InspectorFacts, InspectorPanel, InspectorRow } from "@/components/inspector";
import { Button } from "@/components/ui/button";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { useState } from "react";
import { t } from "../messages/t.ts";
import { useSession } from "../session/store.ts";
import { areaM2 } from "./areaGeometry.ts";

const KINDS: readonly AtticArea["kind"][] = ["trunk", "avoid", "keep-out"];

/**
 * The inspector of a selected Attic area: its kind (changing it keeps the ID, and drops dismissed
 * Crossings when it stops being an Avoid area), its size and its number of corners. Delete removes it.
 */
export function AtticAreaSection({ areaId }: { areaId: string }) {
  const area = useSession((s) => s.plan?.atticAreas.find((a) => a.id === areaId));
  const applyEdit = useSession((s) => s.applyEdit);
  const [error, setError] = useState<string | null>(null);
  if (area === undefined) return null;

  return (
    <InspectorPanel aria-label={t("area.title")} title={t("area.title")}>
      <InspectorRow label={t("area.kind")} htmlFor="area-kind">
        <NativeSelect
          id="area-kind"
          className="w-full"
          value={area.kind}
          onChange={(e) =>
            setError(
              applyEdit({
                type: "updateAtticArea",
                areaId: area.id,
                changes: { kind: e.target.value as AtticArea["kind"] },
              }),
            )
          }
        >
          {KINDS.map((kind) => (
            <NativeSelectOption key={kind} value={kind}>
              {t(`area.${kind}`)}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </InspectorRow>
      <InspectorFacts>
        <dt>{t("area.size")}</dt>
        <dd>{t("area.sizeValue", { area: areaM2(area.polygon).toFixed(2) })}</dd>
        <dt>{t("area.corners")}</dt>
        <dd>{area.polygon.length}</dd>
      </InspectorFacts>
      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          onClick={() => setError(applyEdit({ type: "deleteAtticArea", areaId: area.id }))}
        >
          {t("area.delete")}
        </Button>
      </div>
      {error !== null && <InspectorError>{error}</InspectorError>}
    </InspectorPanel>
  );
}
