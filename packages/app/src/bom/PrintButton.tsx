import { PrinterIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { Bom, Plan } from "@wirepath/engine";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { t } from "../messages/t.ts";
import { PrintPreview } from "./PrintPreview.tsx";

/** The BOM page's Print button: opens the A4 preview. */
export function PrintButton({ plan, bom }: { plan: Plan; bom: Bom }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setOpen(true)}>
        <HugeiconsIcon icon={PrinterIcon} strokeWidth={2} />
        {t("bom.print")}
      </Button>
      {open && <PrintPreview plan={plan} bom={bom} onClose={() => setOpen(false)} />}
    </>
  );
}
