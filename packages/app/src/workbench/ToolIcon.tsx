import type { ReactNode } from "react";
import type { ToolId } from "../keymap/registry.ts";

const ICONS: Record<ToolId, ReactNode> = {
  select: <path d="M5 3l10 7-5 1-2 5z" />,
  pan: <path d="M10 3v14M3 10h14M8 5l2-2 2 2M8 15l2 2 2-2M5 8l-2 2 2 2M15 8l2 2-2 2" />,
  calibrate: <path d="M3 13l10-10 4 4-10 10zM6 10l1.5 1.5M8.5 7.5l2 2M11 5l1.5 1.5" />,
  wallFace: (
    <>
      <path d="M5 15L15 5" />
      <circle cx="5" cy="15" r="1.6" />
      <circle cx="15" cy="5" r="1.6" />
    </>
  ),
  rectangle: <rect x="4" y="5" width="12" height="10" />,
  divider: <path d="M3 10h2.5M8.5 10h3M14.5 10H17" />,
  room: (
    <>
      <path d="M4 5l11-1 1 11-10 1z" />
      <path d="M8 9h4M8 12h3" />
    </>
  ),
  opening: <path d="M4 16h12M5 16V5a11 11 0 0 1 11 11" />,
  device: (
    <>
      <circle cx="10" cy="10" r="6" />
      <path d="M5.8 5.8l8.4 8.4M14.2 5.8l-8.4 8.4" />
    </>
  ),
  eave: (
    <>
      <path d="M2 13L10 5l8 8" />
      <path d="M2 16h16" strokeWidth="2.4" />
    </>
  ),
  trunk: (
    <>
      <rect x="3" y="7" width="14" height="6" />
      <path d="M6 13l4-6M10 13l4-6" />
    </>
  ),
  avoid: <rect x="4" y="4" width="12" height="12" strokeDasharray="3 2" />,
  keepOut: (
    <>
      <rect x="4" y="4" width="12" height="12" />
      <path d="M4 4l12 12M16 4L4 16" />
    </>
  ),
};

/** A tool's 20 px line icon, drawn in the current text colour. */
export function ToolIcon({ tool }: { tool: ToolId }) {
  return (
    <svg
      viewBox="0 0 20 20"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {ICONS[tool]}
    </svg>
  );
}
