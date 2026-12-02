// PROTOTYPE (throwaway, round 4): the floating bar that switches the readability themes (?theme=).
import { useEffect, useState } from "react";
import "./themes.css";

const THEMES = [
  { key: "now", name: "Current look" },
  { key: "a", name: "Light" },
  { key: "b", name: "Dark, high contrast" },
  { key: "c", name: "Light, system font" },
  { key: "d", name: "Clean, 13 px" },
  { key: "e", name: "Clean, 14 px" },
] as const;

const current = () => new URLSearchParams(location.search).get("theme") ?? "d";

/** Applied before the first render, so the page never flashes the other theme. */
export function applyTheme() {
  const k = current();
  if (k === "now") delete document.documentElement.dataset.pt;
  else document.documentElement.dataset.pt = k;
}

export function ThemeSwitcher() {
  const [, bump] = useState(0);
  const i = Math.max(0, THEMES.findIndex((t) => t.key === current()));
  const go = (d: number) => {
    const next = THEMES[(i + d + THEMES.length) % THEMES.length]!;
    const url = new URL(location.href);
    url.searchParams.set("theme", next.key);
    history.replaceState(null, "", url);
    applyTheme();
    bump((n) => n + 1);
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
      if ((e.target as HTMLElement).closest("input, textarea, select, [contenteditable]")) return;
      go(e.key === "ArrowLeft" ? -1 : 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  const t = THEMES[i]!;
  const btn = { all: "unset", cursor: "pointer", padding: "0 6px" } as const;
  return (
    <div
      role="toolbar"
      aria-label="Prototype themes"
      style={{
        position: "fixed", left: "50%", bottom: 40, transform: "translateX(-50%)", zIndex: 9999,
        display: "flex", gap: 12, alignItems: "center", padding: "6px 14px", borderRadius: 999,
        background: "#111", color: "#fff", fontSize: 14, fontFamily: "system-ui", boxShadow: "0 4px 18px rgb(0 0 0 / 0.35)",
      }}
    >
      <button type="button" style={btn} onClick={() => go(-1)} aria-label="Previous theme">←</button>
      <span>{i}: {t.name}</span>
      <button type="button" style={btn} onClick={() => go(1)} aria-label="Next theme">→</button>
      <span style={{ opacity: 0.6 }}>Alt ← →</span>
    </div>
  );
}
