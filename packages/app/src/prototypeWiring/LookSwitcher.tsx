// PROTOTYPE (throwaway, branch prototype/look-overhaul): three overhauls of the app's look,
// switchable with ?look= and the floating bar (Alt ← →). Each is CSS only, over the real app.
//   now  the current look (round 5 "Clean, 13 px")
//   a    Workshop: framed canvas, icon rail, breadcrumb bar, segmented views, inspector cards
//   b    Floating: the plan full-bleed, every panel floats over it
//   c    Drawing sheet: blueprint navy, tool ribbon, spec-sheet inspector, title-block status bar
import { useEffect, useState } from "react";
import "./looks.css";

const LOOKS = [
  { key: "now", name: "Current look" },
  { key: "a", name: "Workshop" },
  { key: "b", name: "Floating" },
  { key: "c", name: "Drawing sheet" },
] as const;

const current = () => new URLSearchParams(location.search).get("look") ?? "a";

/** Applied before the first render, so the page never flashes the other look. */
export function applyLook() {
  const k = current();
  if (k === "now") delete document.documentElement.dataset.look;
  else document.documentElement.dataset.look = k;
}

export function LookSwitcher() {
  const [, bump] = useState(0);
  const i = Math.max(0, LOOKS.findIndex((t) => t.key === current()));
  const go = (d: number) => {
    const next = LOOKS[(i + d + LOOKS.length) % LOOKS.length]!;
    const url = new URL(location.href);
    url.searchParams.set("look", next.key);
    history.replaceState(null, "", url);
    applyLook();
    bump((n) => n + 1);
    window.dispatchEvent(new Event("resize"));
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
      if ((e.target as HTMLElement).closest("input, textarea, select, [contenteditable]")) return;
      e.preventDefault();
      go(e.key === "ArrowLeft" ? -1 : 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  const t = LOOKS[i]!;
  const btn = { all: "unset", cursor: "pointer", padding: "0 6px" } as const;
  return (
    <div
      role="toolbar"
      aria-label="Prototype looks"
      style={{
        position: "fixed", left: "50%", bottom: 56, transform: "translateX(-50%)", zIndex: 9999,
        display: "flex", gap: 12, alignItems: "center", padding: "6px 14px", borderRadius: 999,
        background: "#d01f6a", color: "#fff", fontSize: 13, fontFamily: "system-ui", boxShadow: "0 4px 18px rgb(0 0 0 / 0.35)",
      }}
    >
      <button type="button" style={btn} onClick={() => go(-1)} aria-label="Previous look">←</button>
      <span>{t.key.toUpperCase()}: {t.name}</span>
      <button type="button" style={btn} onClick={() => go(1)} aria-label="Next look">→</button>
      <span style={{ opacity: 0.7 }}>Alt ← →</span>
    </div>
  );
}
