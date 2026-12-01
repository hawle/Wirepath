import { useEffect, useRef, useState, type ReactNode } from "react";
import styles from "./Menu.module.css";

interface Props {
  /** The button that opens the menu. */
  trigger: ReactNode;
  /** Names the menu; the trigger button is named by its own content. */
  label: string;
  /** The menu items; call `close` after one is chosen. */
  children: (close: () => void) => ReactNode;
  /** `dialog`: a popover holding a form or a list, not menu items. */
  kind?: "menu" | "dialog";
  /** Which edge of the trigger the panel lines up with; `end` for a trigger at the right of the bar. */
  align?: "start" | "end";
  /** Extra class for the trigger button, for a menu that needs to look like a button of its page. */
  triggerClassName?: string;
}

/** A button with a drop-down menu that closes on a choice, an outside click or Esc. */
export function Menu({ trigger, label, children, kind = "menu", align = "start", triggerClassName }: Props) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const close = () => setOpen(false);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    // Capture and stop, so Esc closes the menu before it reaches the global keys.
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [open]);

  return (
    <div ref={root} className={styles.menu}>
      <button
        type="button"
        className={[styles.trigger, triggerClassName].filter(Boolean).join(" ")}
        title={label}
        aria-haspopup={kind}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {trigger}
      </button>
      {open && (
        <div
          className={[styles.panel, align === "end" ? styles.alignEnd : ""].filter(Boolean).join(" ")}
          role={kind}
          aria-label={label}
        >
          {children(close)}
        </div>
      )}
    </div>
  );
}
