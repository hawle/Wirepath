import { ComputerIcon, Moon02Icon, Sun03Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tip } from "../ui/Tip.tsx";
import { t } from "../messages/t.ts";
import { setTheme, useTheme, type ThemeChoice } from "./theme.ts";

const ICONS = { light: Sun03Icon, dark: Moon02Icon, system: ComputerIcon } as const;

/** An icon button that picks light, dark or the system's colour mode. */
export function ThemeToggle() {
  const theme = useTheme();
  return (
    <DropdownMenu>
      <Tip text={t("theme.label")}>
        <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label={t("theme.label")} />}>
          <HugeiconsIcon
            key={theme}
            icon={ICONS[theme]}
            strokeWidth={2}
            className="animate-in duration-200 fade-in-0 zoom-in-75"
          />
        </DropdownMenuTrigger>
      </Tip>
      <DropdownMenuContent align="end" className="w-36">
        <DropdownMenuGroup>
          <DropdownMenuRadioGroup value={theme} onValueChange={(v) => setTheme(v as ThemeChoice)}>
            {(["light", "dark", "system"] as const).map((c) => (
              <DropdownMenuRadioItem key={c} value={c}>
                <HugeiconsIcon icon={ICONS[c]} strokeWidth={2} />
                {t(`theme.${c}`)}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
