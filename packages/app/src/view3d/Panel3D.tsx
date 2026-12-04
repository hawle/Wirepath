import { lazy, Suspense } from "react";
import { t } from "../messages/t.ts";
import { Header3D } from "./controls.tsx";

// three.js is large: it loads with the first 3D panel, not with the app.
const Scene3D = lazy(() => import("./Scene3D.tsx").then((m) => ({ default: m.Scene3D })));

/** The 3D panel: its header and the scene. */
export function Panel3D() {
  return (
    <div className="flex min-h-0 min-w-0 flex-col" data-testid="panel-3d">
      <Header3D />
      <div className="relative min-h-0 min-w-0 flex-1 overflow-hidden bg-background">
        <Suspense
          fallback={
            <span className="absolute inset-0 grid place-items-center text-muted-foreground">
              {t("view3d.loading")}
            </span>
          }
        >
          <Scene3D />
        </Suspense>
      </div>
    </div>
  );
}
