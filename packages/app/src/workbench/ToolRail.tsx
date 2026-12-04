import { Fragment } from "react";
import { Kbd } from "@/components/ui/kbd";
import { Separator } from "@/components/ui/separator";
import { Toggle } from "@/components/ui/toggle";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { currentPlatform, displayKeys, railGroups } from "../keymap/registry.ts";
import { t } from "../messages/t.ts";
import { useSession } from "../session/store.ts";
import { ToolIcon } from "./ToolIcon.tsx";

/** The tools of the current mode, each with its key from the keymap registry. */
export function ToolRail() {
  const mode = useSession((s) => s.mode);
  const active = useSession((s) => s.tool);
  const setTool = useSession((s) => s.setTool);
  const platform = currentPlatform();

  return (
    <nav
      className="flex w-20 flex-col gap-1 overflow-y-auto border-r p-1.5 [grid-area:rail] max-[60rem]:w-auto max-[60rem]:flex-row max-[60rem]:flex-wrap max-[60rem]:border-r-0"
      aria-label={t("rail.label")}
    >
      {railGroups(mode).map((group, i) => (
        <Fragment key={i}>
          {i > 0 && <Separator className="mx-auto my-0.5 w-3/5 max-[60rem]:hidden" />}
          {group.map((binding) => {
            const tool = binding.tool!;
            const name = t(`tool.${tool}`);
            const keys = displayKeys(binding, platform);
            return (
              <Tooltip key={binding.id}>
                <TooltipTrigger
                  render={
                    <Toggle
                      aria-label={name}
                      aria-keyshortcuts={keys}
                      pressed={active === tool}
                      onPressedChange={() => setTool(tool)}
                      className="relative h-auto min-h-13 w-full flex-col gap-1 px-1.5 pt-2.5 pb-2 text-center text-[0.625rem] leading-tight whitespace-normal [&_svg]:transition-transform [&_svg]:duration-150 [&_svg]:ease-snappy hover:[&_svg]:-translate-y-px text-muted-foreground aria-pressed:bg-primary aria-pressed:text-primary-foreground"
                    >
                      <Kbd
                        aria-hidden="true"
                        className="absolute top-1 right-1 h-auto min-w-0 bg-transparent px-0.5 text-[0.5625rem] text-inherit opacity-70"
                      >
                        {keys}
                      </Kbd>
                      <ToolIcon tool={tool} />
                      <span aria-hidden="true">{name}</span>
                    </Toggle>
                  }
                />
                <TooltipContent side="right">
                  {name}
                  <Kbd>{keys}</Kbd>
                </TooltipContent>
              </Tooltip>
            );
          })}
        </Fragment>
      ))}
    </nav>
  );
}
