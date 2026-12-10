import { bom as computeBom } from "@wirepath/engine";
import { useDeferredValue, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { t } from "../messages/t.ts";
import { useSession } from "../session/store.ts";
import { projectSettingsStore } from "../settings/projectSettingsStore.ts";
import { bomUiStore } from "./bomUiStore.ts";
import { ExportCsvDialog } from "./ExportCsvDialog.tsx";
import { NoRouteBanner } from "./NoRouteBanner.tsx";
import { PrintButton } from "./PrintButton.tsx";
import { BOM_SECTIONS } from "./sections.tsx";

/**
 * The BOM tab (#234 layout A): one page that reads like the printout, with a contents rail. A
 * title and the cable count, the totals row, the no-route banner, then each of `BOM_SECTIONS`.
 * Everything comes from the engine's `bom(plan)`, recomputed when the Plan (and its routes) change.
 * The page follows the Plan deferred: an edit's own frame (the edit, its Warnings, the routing run
 * it starts) stays short, and the BOM is computed and drawn in a frame after it.
 */
export function BomPage() {
  const plan = useDeferredValue(useSession((s) => s.plan));
  const scroller = useRef<HTMLDivElement>(null);
  const [csvOpen, setCsvOpen] = useState(false);
  // Back to BOM (and any return to the tab) comes back to where the page was.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el === null) return;
    el.scrollTop = bomUiStore.getState().scrollTop;
    return () => bomUiStore.getState().setScrollTop(el.scrollTop);
  }, [plan === null]);
  if (plan === null) return null;
  const bom = computeBom(plan);
  const unrouted = bom.unrouted.length;
  const totals = BOM_SECTIONS.flatMap((s) =>
    s.total === undefined
      ? []
      : [{ id: s.id, label: t(s.total.label ?? s.title), value: s.total.value(bom) }],
  );
  return (
    <div className="grid h-full min-h-0 grid-cols-[13rem_minmax(0,1fr)] bg-background text-[13px] leading-5">
      <nav aria-label={t("bom.sections")} className="overflow-auto border-r px-3 py-5">
        <p className="px-2 pb-2 text-xs font-semibold text-muted-foreground">{t("bom.onThisPage")}</p>
        <ul className="flex flex-col gap-0.5">
          {BOM_SECTIONS.map((s) => (
            <li key={s.id}>
              <a
                href={`#${s.id}`}
                onClick={(e) => {
                  e.preventDefault();
                  document.getElementById(s.id)?.scrollIntoView?.({ behavior: "smooth" });
                }}
                className="flex items-center justify-between rounded-md px-2 py-1 hover:bg-muted"
              >
                {t(s.title)}
                <span className="text-xs text-muted-foreground tabular-nums">{s.count(bom)}</span>
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <div ref={scroller} data-bom-scroll="" className="min-h-0 overflow-auto">
        <div className="mx-auto flex max-w-4xl flex-col gap-8 px-8 pt-5 pb-32">
          <header className="flex flex-col gap-1">
            <div className="flex items-center justify-between gap-2">
              <h1 className="text-lg leading-6 font-semibold tracking-tight">{t("bom.title")}</h1>
              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" onClick={() => setCsvOpen(true)}>
                  {t("bom.csv.button")}
                </Button>
                <PrintButton plan={plan} bom={bom} />
              </div>
            </div>
            <p className="text-muted-foreground">
              {unrouted === 0
                ? t("bom.subtitle", { cables: bom.cableCount })
                : t("bom.subtitleUnrouted", { cables: bom.cableCount, unrouted })}{" "}
              <span>{t("bom.lengthsNote")}</span>{" "}
              <Button
                variant="link"
                className="h-auto p-0 text-[13px]"
                onClick={() => projectSettingsStore.getState().openAt("bom")}
              >
                {t("bom.settingsLink")}
              </Button>
            </p>
          </header>
          <div className="-mt-4 flex flex-col gap-3">
            <ul
              aria-label={t("bom.totals")}
              className="grid grid-cols-[repeat(auto-fill,minmax(8rem,1fr))] gap-2"
            >
              {totals.map((cell) => (
                <li
                  key={cell.id}
                  aria-label={cell.label}
                  className="rounded-lg bg-muted/50 px-3 py-2 ring-1 ring-border"
                >
                  <span className="block text-[11px] leading-4 text-muted-foreground">{cell.label}</span>
                  <span className="block text-base leading-6 font-semibold tabular-nums">{cell.value}</span>
                </li>
              ))}
            </ul>
            <NoRouteBanner bom={bom} plan={plan} />
          </div>
          {BOM_SECTIONS.map(({ id, title, meta, Component }) => (
            <section key={id} id={id} aria-labelledby={`${id}-title`} className="scroll-mt-4">
              <div className="flex items-baseline gap-2 pb-2">
                <h2 id={`${id}-title`} className="text-sm font-semibold">
                  {t(title)}
                </h2>
                {meta !== undefined && <span className="text-xs text-muted-foreground">{t(meta)}</span>}
              </div>
              <Component bom={bom} plan={plan} />
            </section>
          ))}
        </div>
      </div>
      <ExportCsvDialog bom={bom} plan={plan} open={csvOpen} onOpenChange={setCsvOpen} />
    </div>
  );
}
