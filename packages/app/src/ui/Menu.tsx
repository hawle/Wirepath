import { useEffect, useRef, useState, type ReactNode } from "react";
import styles from "./Menu.module.css";

interface Props {
  /** The button that opens the menu. */
  trigger: ReactNode;
  /** Names the menu; the trigger button is named by its own content. */
  label: string;
  /** The menu items; call `close` after one is chosen. */
  children: (close: () => void) => ReactNode;
}

/** A button with a drop-down menu that closes on a choice, an outside click or Esc. */
export function Menu({ trigger, label, children }: Props) {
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
        className={styles.trigger}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {trigger}
      </button>
      {open && (
        <div className={styles.panel} role="menu" aria-label={label}>
          {children(close)}
        </div>
      )}
    </div>
  );
}
