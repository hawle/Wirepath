import { useEffect, useRef, type KeyboardEvent, type RefObject } from "react";
import { t } from "../messages/t.ts";
import { useSession } from "../session/store.ts";
import { pickLabel } from "./pickLabels.ts";
import { pickStore, usePickStore } from "./pickStore.ts";
import { selectFrom3d } from "./reveal.ts";
import { selectionItemOf } from "./scene/picking.ts";

/**
 * The 3D right-click menu: everything under the cursor, "kind · name", in rank order. Hovering a
 * row highlights its object, clicking selects it; Esc or a click elsewhere closes it. A DOM
 * overlay over the canvas (`within` is the box it is placed in).
 */
export function PickMenu({ within }: { within: RefObject<HTMLElement | null> }) {
  const menu = usePickStore((s) => s.menu);
  const plan = useSession((s) => s.plan);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (menu === null) return;
    const outside = (e: PointerEvent) => {
      if (!list.current?.contains(e.target as Node)) pickStore.getState().close();
    };
    const esc = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation(); // Esc closes the menu only: it does not also clear the selection
      e.preventDefault();
      pickStore.getState().close();
    };
    document.addEventListener("pointerdown", outside, true);
    window.addEventListener("keydown", esc, true);
    list.current?.querySelector("button")?.focus();
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      window.removeEventListener("keydown", esc, true);
    };
  }, [menu]);

  if (menu === null || plan === null) return null;
  const box = within.current?.getBoundingClientRect();
  const left = menu.x - (box?.left ?? 0);
  const top = menu.y - (box?.top ?? 0);
  const move = (e: KeyboardEvent) => {
    const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (step === 0) return;
    e.preventDefault();
    const rows = [...(list.current?.querySelectorAll("button") ?? [])];
    const at = rows.indexOf(document.activeElement as HTMLButtonElement);
    rows[(at + step + rows.length) % rows.length]?.focus();
  };

  return (
    <div
      ref={list}
      className="absolute z-50 grid max-h-[60%] max-w-70 min-w-44 gap-0.5 overflow-auto rounded-lg bg-popover p-1 text-popover-foreground shadow-md ring-1 ring-foreground/10"
      style={{ left, top }}
      role="menu"
      aria-label={t("view3d.pickMenu")}
      onKeyDown={move}
      onContextMenu={(e) => e.preventDefault()}
    >
      {menu.picks.map((pick) => (
        <button
          key={`${pick.kind}:${pick.id}`}
          type="button"
          role="menuitem"
          className="flex min-h-7 items-center rounded-md px-2 text-left text-xs outline-none hover:bg-accent hover:text-accent-foreground focus-visible:bg-accent focus-visible:text-accent-foreground"
          onPointerEnter={() => pickStore.getState().setHover(pick)}
          onPointerLeave={() => pickStore.getState().setHover(null)}
          onFocus={() => pickStore.getState().setHover(pick)}
          onBlur={() => pickStore.getState().setHover(null)}
          onClick={() => {
            selectFrom3d([selectionItemOf(pick)]);
            pickStore.getState().close();
          }}
        >
          {pickLabel(plan, pick)}
        </button>
      ))}
    </div>
  );
}
