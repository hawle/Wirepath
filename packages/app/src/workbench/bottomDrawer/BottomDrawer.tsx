import { useState } from "react";
import { cn } from "@/lib/utils";
import { Drawer, DrawerContent, DrawerTitle } from "@/components/ui/drawer-radix";
import { Separator } from "@/components/ui/separator";
import { t } from "../../messages/t.ts";
import { layoutStore, useLayout } from "../layoutStore.ts";
import { DRAWER_BODY, PEEK_ITEMS, PEEK_LINE, type DrawerBody } from "./items.ts";

/** The peek, measured from the drawer's host (which ends at the status bar). Matches `--peek-h`. */
const PEEK = "48px";
const OPEN = "340px";

const alwaysClosed = () => false;

/**
 * The bottom drawer: shadcn's Radix Drawer (`vaul`, the app's only Radix component) with snap
 * points. Always there on the Plan tab: closed, it peeks 48 px above the status bar with the view
 * toggles (`PEEK_ITEMS`) and the `PEEK_LINE`; pulled open it shows the `DRAWER_BODY`. It lives in
 * a host over the stage and the peek row, so it never covers the top bar or the status bar.
 */
export function BottomDrawer() {
  const body: DrawerBody | null = DRAWER_BODY;
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const useCanOpen = body?.useCanOpen ?? alwaysClosed;
  const canOpen = useCanOpen() && body !== null;
  const open = useLayout((s) => s.drawerOpen) && canOpen;
  return (
    <>
      <div
        ref={setHost}
        className={cn(
          "pointer-events-none absolute inset-0 z-30 overflow-hidden [contain:paint]",
          open && "z-[51]",
        )}
        data-testid="bottom-drawer-host"
      />
      {host !== null && (
        <Drawer
          open
          container={host}
          modal={false}
          dismissible={false}
          noBodyStyles
          snapPoints={canOpen ? [PEEK, OPEN] : [PEEK]}
          activeSnapPoint={open ? OPEN : PEEK}
          setActiveSnapPoint={(point) => layoutStore.getState().setDrawerOpen(point === OPEN && canOpen)}
        >
          <DrawerContent
            overlay={false}
            aria-describedby={undefined}
            className="pointer-events-auto z-30 mt-0! h-full! max-h-none! rounded-t-xl shadow-[0_-6px_20px_rgb(0_0_0/0.08)] dark:shadow-[0_-6px_20px_rgb(0_0_0/0.4)] [&>div:first-child]:mt-1 [&>div:first-child]:h-1 [&>div:first-child]:w-10"
          >
            <DrawerTitle className="sr-only">{t("drawer.label")}</DrawerTitle>
            <div
              role="toolbar"
              aria-label={t("drawer.label")}
              className="flex h-9.5 shrink-0 items-center gap-2 overflow-x-auto px-3"
            >
              {PEEK_ITEMS.map(({ id, Component }) => (
                <Component key={id} />
              ))}
              {PEEK_LINE !== null && (
                <>
                  <Separator orientation="vertical" className="mx-1 h-5 self-center" />
                  <PEEK_LINE.Component />
                </>
              )}
            </div>
            {body !== null && canOpen && (
              <div className="flex min-h-0 flex-1 flex-col border-t" data-vaul-no-drag="">
                <body.Component />
              </div>
            )}
          </DrawerContent>
        </Drawer>
      )}
    </>
  );
}
