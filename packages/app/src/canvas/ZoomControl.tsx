import { HugeiconsIcon } from "@hugeicons/react";
import { Add01Icon, CenterFocusIcon, MinusSignIcon } from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { t } from "../messages/t.ts";
import { useSession } from "../session/store.ts";
import { ZOOM_STEP, zoomPercent } from "../view/matrix.ts";

/** Zoom out, the zoom level, zoom in and fit, bottom right of the canvas. */
export function ZoomControl() {
  const view = useSession((s) => s.view);
  const zoomBy = useSession((s) => s.zoomBy);
  const fit = useSession((s) => s.fit);

  return (
    <ButtonGroup className="absolute right-3 bottom-3 z-10 items-center rounded-lg border bg-background/90 shadow-sm">
      <Button
        variant="ghost"
        size="icon"
        aria-label={t("canvas.zoomOut")}
        onClick={() => zoomBy(1 / ZOOM_STEP)}
      >
        <HugeiconsIcon icon={MinusSignIcon} strokeWidth={2} />
      </Button>
      <span
        className="min-w-11 text-center text-xs text-muted-foreground tabular-nums"
        data-testid="zoom-percent"
      >
        {zoomPercent(view)}%
      </span>
      <Button variant="ghost" size="icon" aria-label={t("canvas.zoomIn")} onClick={() => zoomBy(ZOOM_STEP)}>
        <HugeiconsIcon icon={Add01Icon} strokeWidth={2} />
      </Button>
      <Tooltip>
        <TooltipTrigger
          render={
            <Button variant="ghost" size="icon" aria-label={t("canvas.fit")} onClick={fit}>
              <HugeiconsIcon icon={CenterFocusIcon} strokeWidth={2} />
            </Button>
          }
        />
        <TooltipContent side="top">{t("canvas.fit")}</TooltipContent>
      </Tooltip>
    </ButtonGroup>
  );
}
