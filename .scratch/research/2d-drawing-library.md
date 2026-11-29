# Research: 2D drawing library for tracing

Ticket: hawle/Wirepath#20 (parent #19, blocks #29). Researched 2026-11-29.

**Question:** Which rendering approach should the Milestone 2 editor use: plain SVG (rendered by React), react-konva, or raw Canvas? Compare snapping, hit-testing, pan/zoom over a large underlay image, performance with a few hundred objects, React integration, TypeScript and maintenance health.

## Recommendation

**Use plain SVG rendered by React. Add no drawing library.** Keep the view transform (pan and zoom) and all geometry (snapping, Wall face pairing, picking tolerances) in pure TypeScript. The SVG layer only displays state and forwards pointer events.

Fallbacks:

- **Hybrid:** if one layer gets heavy, draw it on a `<canvas>` behind the SVG with the same transform. Headroom shading is the likely candidate because it is a raster-like gradient.
- **react-konva:** the runner-up if object counts reach the thousands, or if we need raster effects such as filters or caching.

Fabric.js, PixiJS / @pixi/react and raw Canvas are not recommended (see "Alternatives considered").

### Why

1. **The scale is small.** One house is a few hundred Wall faces, rooms, devices and attic areas. This is well within what the DOM handles. Konva's own docs add per-node costs to beat the DOM, such as one canvas per layer at about 41 MB on a 1080p retina stage, and a warning above five layers [K-perf]. We would pay that complexity for nothing.
2. **Snapping is app logic in every option.** Konva has no snapping API. Its official snapping demo hand-computes guide lines inside `dragmove` [K-snap]. Wirepath's snapping (to face endpoints, parallel faces 5–70 cm apart, room corners, calibrated grid) works in world units (cm), so it belongs in pure TS whatever renders it. It can then be unit-tested without a browser.
3. **Hit-testing is native and precise in SVG.** `pointer-events="stroke"` / `visibleStroke` targets only the stroke band [MDN-pe]. A transparent wide "halo" path over each thin face line gives a forgiving pick target. That is the same idea as Konva's `hitStrokeWidth` [K-hit]. `vector-effect="non-scaling-stroke"` keeps line widths and halo widths constant at any zoom [MDN-ve]. All of these are Baseline "widely available" [MDN-pe][MDN-ve].
4. **Pan and zoom are about 50 lines in every option.** Konva's zoom-to-pointer is also manual: you read the pointer, rescale the stage and reposition it [K-zoom]. In SVG it is one `transform` on a root `<g>` (or the `viewBox`) holding the underlay `<image>` and all geometry. The view matrix should be app state, not something read back from the DOM. jsdom does no layout and returns zeros for layout properties [jsdom], so code that depends on `getScreenCTM()` [MDN-ctm] would be untestable. Owning the matrix gives one tested world↔screen mapping, and calibration (two clicks plus a real length) uses it too.
5. **Large underlay image.** The SVG `<image>` is decoded once and composited by the browser on each transform change. With canvas (Konva or raw), the image must be redrawn with `drawImage` on every pan or zoom frame. Konva's advice is to put it on its own `listening(false)` layer [K-perf]. In both cases the decoded bitmap dominates memory, not the renderer. Neither approach gains much over the other here. For very large scans we could downscale on import, which a later ticket can decide.
6. **React integration with no extra reconciler.** SVG is part of react-dom. react-konva is a custom reconciler and tracks React minor versions: v19.3 needs `react@^19.3.0`, and v19.2 / v18 are separate lines [RK-readme][npm]. @react-three/fiber, already chosen for the 3D view, also pins React (`>=19 <19.4`) [npm]. A second pinned renderer doubles the lockstep when React is upgraded. react-konva's `Stage` is also a separate root, so error and Suspense boundaries must go inside it [RK-readme].
7. **Testability and accessibility.** SVG nodes live in the DOM. Testing Library queries, `data-*` attributes, ARIA and CSS (selection and hover styles) all work on them. In jsdom, a `<canvas>` acts like a `<div>` unless `@napi-rs/canvas` is installed [jsdom]. So a canvas scene is invisible to DOM tests.
8. **TypeScript.** SVG JSX types ship with `@types/react`. Konva ships its own `.d.ts` (`lib/index.d.ts`), react-konva ships `ReactKonvaCore.d.ts` [npm], and both are fine. TypeScript does not separate the options.

### Trade-offs we accept

- **React re-render cost on pointer move.** Dragging a vertex must not re-render hundreds of nodes. Mitigations: keep transient drag or preview state in a small component (or a ref plus direct attribute writes), memoize static layers, and give geometry stable `key`s from domain IDs. Konva avoids this by mutating nodes imperatively. We give that up.
- **No built-in transformer or drag helpers.** Konva has `Transformer` and draggable nodes. We write our own handles. The editor's needs are narrow (move a point or line, draw a polyline or rectangle, select), so this is little work.
- **Performance ceiling.** The "few hundred objects are fine" claim is engineering judgment, not a measured benchmark from a primary source. Verify it early: the editor-shell ticket should render about 1,000 faces over a 10k px underlay and drag a vertex at 60 fps. If that fails, move the offending layer to canvas (hybrid) before considering Konva.

## Comparison

| Criterion | Plain SVG + React | react-konva (Konva on canvas) | Raw Canvas 2D |
|---|---|---|---|
| Snapping | App logic (pure TS) | App logic; demo is manual [K-snap] | App logic |
| Hit-testing | Native per element; `pointer-events` stroke/fill; halo paths [MDN-pe] | Hit canvas per layer, `hitFunc`, `hitStrokeWidth` [K-hit] | Hand-rolled: `isPointInStroke(Path2D,…)` per object [MDN-ips] or own spatial index |
| Pan/zoom | One transform on root `<g>`; `non-scaling-stroke` [MDN-ve] | Manual stage scale/position [K-zoom] | Manual `setTransform`, full redraw |
| Large underlay | `<image>`, composited | Image node on non-listening layer, redrawn on pan/zoom [K-perf] | `drawImage` every frame |
| Few hundred objects | Comfortable (judgment; verify) | Comfortable; tuning knobs documented [K-perf] | Fastest raw, but you build a scene graph |
| React 18/19 | Native in react-dom | Custom reconciler; major/minor-locked to React [RK-readme] | Imperative in `useEffect` |
| TypeScript | `@types/react` | Bundled `.d.ts` | DOM lib types |
| Tests (jsdom) | DOM-queryable | Canvas is a `<div>` without `@napi-rs/canvas` [jsdom] | Same |
| Dependencies | None | `konva` (~2 MB unpacked) + `react-konva` | None |
| Maintenance | Web platform | konva 10.11.0 (2026-11-23), react-konva 19.3.2 (2026-10-15), 0–5 open issues, MIT [npm][gh] | Web platform |

## Alternatives considered

- **Fabric.js 7.4.0** (2026-05-18). An imperative object model with built-in selection and transform controls. It has no first-party React binding, and 465 open issues [npm][gh]. Its controls are aimed at freeform graphic design, not constrained CAD-like tracing.
- **PixiJS 8.23 + @pixi/react 9.0.0** (2026-11-25, needs React ≥19) [npm]. WebGL is built for tens of thousands of sprites, which is overkill here. It adds a third renderer next to react-dom and r3f, and @pixi/react has 45 open issues [gh].
- **Pan/zoom helpers** (react-zoom-pan-pinch 4.4.0, d3-zoom 3.0.1) [npm]. These are optional. They wrap a container in a CSS transform, which splits the world↔screen mapping from our snapping math. Owning the matrix is simpler and testable. `@use-gesture/react` (last release 2024-03) is stale [npm].
- **@xyflow/react.** A node-graph editor, not a geometry editor. Not a fit.

## Sources

- [K-perf] Konva, "All performance tips": https://konvajs.org/docs/performance/All_Performance_Tips.html
- [K-snap] Konva, "Objects snapping" demo: https://konvajs.org/docs/sandbox/Objects_Snapping.html
- [K-zoom] Konva, "Zooming relative to pointer": https://konvajs.org/docs/sandbox/Zooming_Relative_To_Pointer.html
- [K-hit] Konva, "Custom hit region" (`hitFunc`, `hitStrokeWidth`): https://konvajs.org/docs/events/Custom_Hit_Region.html
- [RK-readme] react-konva README (version matrix, Stage root, strict mode, core import): https://github.com/konvajs/react-konva and https://konvajs.org/docs/react/index.html
- [MDN-pe] MDN, SVG `pointer-events`: https://developer.mozilla.org/en-US/docs/Web/SVG/Reference/Attribute/pointer-events
- [MDN-ve] MDN, SVG `vector-effect`: https://developer.mozilla.org/en-US/docs/Web/SVG/Reference/Attribute/vector-effect
- [MDN-ctm] MDN, `SVGGraphicsElement.getScreenCTM()`: https://developer.mozilla.org/en-US/docs/Web/API/SVGGraphicsElement/getScreenCTM
- [MDN-ips] MDN, `CanvasRenderingContext2D.isPointInStroke()`: https://developer.mozilla.org/en-US/docs/Web/API/CanvasRenderingContext2D/isPointInStroke
- [jsdom] jsdom README (canvas backend, no layout): https://github.com/jsdom/jsdom
- [npm] npm registry metadata, fetched 2026-11-29 (latest version, publish date, peerDependencies, types): `https://registry.npmjs.org/<pkg>` for konva, react-konva, react, @react-three/fiber, fabric, pixi.js, @pixi/react, react-zoom-pan-pinch, d3-zoom, @use-gesture/react, react-svg-pan-zoom, @xyflow/react
- [gh] GitHub API repo metadata, fetched 2026-11-29: konva 15.1k stars / 5 open issues / pushed 2026-11-25. react-konva 6.4k / 0 / 2026-10-15. fabric.js 465 open issues. pixi-react 45 open issues.
