/**
 * The view matrix: how plan millimetres map to screen pixels. Pure functions over plain values.
 * The view is never part of the undo history.
 */

/** `screen = plan * scale + (x, y)`; `scale` is pixels per millimetre. */
export interface View {
  readonly scale: number;
  readonly x: number;
  readonly y: number;
}

export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface Size {
  readonly width: number;
  readonly height: number;
}

/** A box in plan millimetres. */
export interface Bounds {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
}

/** 1 px per 20 m to 2 px per mm. */
export const MIN_SCALE = 0.05 / 1000;
export const MAX_SCALE = 2;

/** The scale the zoom control calls 100%: 100 px per metre. */
const SCALE_AT_100_PERCENT = 0.1;

/** The zoom step of the + and − buttons and keys. */
export const ZOOM_STEP = 1.25;

/** What the viewport shows before it has a size: 100% with the plan origin in the top left. */
export const INITIAL_VIEW: View = { scale: SCALE_AT_100_PERCENT, x: 0, y: 0 };

const clampScale = (scale: number) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));

export function planToScreen(view: View, p: Point): Point {
  return { x: p.x * view.scale + view.x, y: p.y * view.scale + view.y };
}

export function screenToPlan(view: View, p: Point): Point {
  return { x: (p.x - view.x) / view.scale, y: (p.y - view.y) / view.scale };
}

export function panBy(view: View, dx: number, dy: number): View {
  return { scale: view.scale, x: view.x + dx, y: view.y + dy };
}

/** Zoom by `factor` about a screen point, which stays where it is. The scale stays within its limits. */
export function zoomAt(view: View, anchor: Point, factor: number): View {
  const scale = clampScale(view.scale * factor);
  const k = scale / view.scale;
  return { scale, x: anchor.x - (anchor.x - view.x) * k, y: anchor.y - (anchor.y - view.y) * k };
}

/**
 * Pan so that a plan point is on screen: unchanged (the same View) when it already is, more than
 * `margin` pixels inside the edges; otherwise the point goes to the middle. The scale stays.
 */
export function revealPoint(view: View, viewport: Size, point: Point, margin: number): View {
  const screen = planToScreen(view, point);
  const inside =
    screen.x >= margin &&
    screen.x <= viewport.width - margin &&
    screen.y >= margin &&
    screen.y <= viewport.height - margin;
  if (inside) return view;
  return {
    scale: view.scale,
    x: viewport.width / 2 - point.x * view.scale,
    y: viewport.height / 2 - point.y * view.scale,
  };
}

/** Show `bounds` as large as the viewport allows, centred, with `padding` pixels around. Empty plan: origin in the middle. */
export function fitView(bounds: Bounds | null, size: Size, padding: number): View {
  const centre = { x: size.width / 2, y: size.height / 2 };
  if (bounds === null) return { scale: SCALE_AT_100_PERCENT, x: centre.x, y: centre.y };
  const width = bounds.maxX - bounds.minX;
  const height = bounds.maxY - bounds.minY;
  const room = {
    width: Math.max(0, size.width - 2 * padding),
    height: Math.max(0, size.height - 2 * padding),
  };
  const wanted = Math.min(
    width > 0 ? room.width / width : Infinity,
    height > 0 ? room.height / height : Infinity,
  );
  // A single point has nothing to fit to; keep the default scale rather than the limit.
  const scale = clampScale(Number.isFinite(wanted) ? wanted : SCALE_AT_100_PERCENT);
  const middle = { x: (bounds.minX + bounds.maxX) / 2, y: (bounds.minY + bounds.maxY) / 2 };
  return { scale, x: centre.x - middle.x * scale, y: centre.y - middle.y * scale };
}

/** The number the zoom control shows. */
export function zoomPercent(view: View): number {
  return Math.round((view.scale / SCALE_AT_100_PERCENT) * 100);
}
