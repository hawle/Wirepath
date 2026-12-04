import { useEffect } from "react";

/**
 * While an overlay is open, Esc closes it and goes no further, so it never reaches the global keys
 * (which would cancel the drawing too). Captured on the document, ahead of every other handler.
 */
export function useEscapeShield(open: boolean, close: () => void) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      close();
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, [open, close]);
}
