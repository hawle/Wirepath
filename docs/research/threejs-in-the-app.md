# three.js in the app (research for #109, map #108)

Researched 2026-11-30. Question: can the app use three.js via react-three-fiber (R3F) + drei as the spec says, and how do we test it?

## Short answer

- Use `three@0.187.0`, `@react-three/fiber@9.8.2`, `@react-three/drei@10.7.9`, `@types/three@0.187.0` with the app's `react`/`react-dom` `~19.3.1`. Verified: installs with no peer warnings, `tsc --noEmit` (TypeScript 7.0.2) passes, Vite 8.4.0 dev and production build both render.
- WebGL renders in headless Playwright Chromium with **no launch flags**: it falls back to SwiftShader on its own. The scene graph and pixels are readable.
- jsdom: `@react-three/test-renderer@9.1.1` tests scene graph, props and click events with no WebGL. `<Canvas>` itself does not run in jsdom without a ResizeObserver polyfill and is not worth testing there.
- **One real bug to design around:** drei's `<Html>` renders EMPTY with R3F 9.8.x on React 19.3.1 (dev and production). Workaround verified: pass an explicit `portal` ref. Details below.

## 1. Versions, React 19.3.1, StrictMode, Vite, TypeScript

Latest on npm today (`npm view`): fiber 9.8.2, drei 10.7.9, three 0.187.0, @types/three 0.187.0, test-renderer 9.1.1. Next majors are only alpha/canary (fiber 10.0.0-alpha.6, drei 11.0.0-alpha.7): do not use.

Peer dependencies (from the published package manifests, `npm view <pkg> peerDependencies`):

| Package | Peers |
|---|---|
| `@react-three/fiber@9.8.2` | `react >=19 <19.4`, `react-dom >=19 <19.4`, `three >=0.156` (expo/react-native optional) |
| `@react-three/drei@10.7.9` | `react ^19`, `react-dom ^19`, `three >=0.159`, `@react-three/fiber ^9.0.0` |
| `@react-three/test-renderer@9.1.1` | `react ^19.0.0`, `three >=0.156`, `@react-three/fiber >=9.0.0` |

So `~19.3.1` is inside fiber's range (this is the source of the spec's "below 19.4" pin). Older fiber 9.7.0 has `react >=19 <19.3`, so it is NOT usable with 19.3.1; do not downgrade fiber to dodge the Html bug.

Verified in `/tmp/r3f-check` (outside the repo): `pnpm add react@~19.3.1 react-dom@~19.3.1 three@0.187.0 @react-three/fiber@9.8.2 @react-three/drei@10.7.9 @react-three/test-renderer@9.1.1`, dev: vite 8.4.0, @vitejs/plugin-react 6.3.0, typescript 7.0.2, @types/react 19.3.3, @types/three 0.187.0, @playwright/test 1.65.1, vitest 5.1.2, jsdom 31.0.1 (same majors as `packages/app`). Result: resolves react 19.3.1, `tsc --noEmit` clean with JSX intrinsic elements (`<mesh>`, `<boxGeometry>`) typed, no `three` alias/dedupe config needed in Vite.

StrictMode: wrapped the app in `<StrictMode>`, scene mounted and rendered normally (double effects are fine for meshes, Edges, Instances, OrbitControls). The only StrictMode-related console noise is the Html issue below.

Console noise to expect: `THREE.Clock: This module has been deprecated. Please use THREE.Timer instead.` (warning from R3F 9.8.2 internals with three 0.187; harmless) and, in Node/vitest, `[THREE_CJS_DEPRECATED] require("three")` from test-renderer (harmless). An e2e that fails on any console warning must allow-list these.

### Known issue: drei `<Html>` content is empty (React 19.3.1 + fiber 9.8.x)

- Upstream: pmndrs/drei#2867 (open, filed 2026-10-04). Title talks about the StrictMode warning "Attempted to synchronously unmount a root while React was already rendering", but a comment shows it also drops content in **production** builds without StrictMode, reproducing on React 19.2.8 and 19.3.0 with fiber 9.8.1; fiber 9.7.0 works. Cause given there: fiber 9.8 mounts its root synchronously inside the Canvas layout effect, `Html` first computes `target` before `events.connected` is set, re-runs its `[target, transform]` effect and ends up with two React roots sharing one container.
- I reproduced it: React 19.3.1 + fiber 9.8.2 + drei 10.7.9, dev server and `vite build && vite preview`: the `<Html>` wrapper `div` is created and positioned but has no children (`label` span absent from DOM), plus the console error above.
- Workaround, verified: give `Html` a stable target so the effect does not re-run, e.g. `<Html portal={someRef}>` where `someRef` is a `RefObject<HTMLElement>` (declared in drei's `Html.d.ts`: `portal?: React.RefObject<HTMLElement>`). With `portal={{ current: document.body }}` the span rendered and the console error disappeared. In the app use a ref to a real overlay container element (state it as a ref that is non-null at first render, e.g. a module-level or parent-owned element).
- Alternatives if that proves fragile: own labels as a React DOM overlay positioned from `camera` projection (what `Html` does internally), or drei `<Text>` (troika, in-canvas). Recheck drei/fiber releases before building labels; 11.0.0-alpha.7 refactors the root lifecycle per the issue but is alpha.

## 2. Headless Playwright Chromium and WebGL

Primary sources: Chromium's headless mode uses software GL (SwiftShader via ANGLE) when no GPU is present; Playwright's `chromium.launch()` takes `args`. I tested rather than assumed.

What I ran (macOS arm64, Playwright 1.65.1, bundled `chromium-1255` / headless shell, `node check.mjs`): launch Chromium with each of `[]`, `["--use-angle=swiftshader","--enable-unsafe-swiftshader"]`, `["--use-gl=angle","--use-angle=swiftshader-webgl"]`, `["--disable-gpu"]`; load the Vite page (800x600 `<Canvas>` with six translucent boxes + Edges + drei Instances + OrbitControls, `gl={{ preserveDrawingBuffer: true }}`, `onCreated` storing the R3F state on `window.__r3f`).

Result, identical for all four variants: WebGL2 context created; `WEBGL_debug_renderer_info` renderer = `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (LLVM 10.0.0) ...), SwiftShader driver)`; `gl.readPixels(400,300)` returned `[76,115,169,214]` (non-blank, translucent blue); `scene.traverse` found all 6 named walls. **Conclusion: no flags needed on macOS.** Not tested: Linux CI (GitHub Actions); expect the same SwiftShader fallback, but if `getContext("webgl2")` is null there, add `--use-angle=swiftshader --enable-unsafe-swiftshader` (the flag set Chromium documents for the software path; harmless to add up front).

Reading state from a test:
- Scene graph: store `state` from `<Canvas onCreated>` on a `window` hook (the app already has a `VITE_TEST_HOOK` pattern; see `playwright.config.ts`), then `page.evaluate(() => window.__r3f.scene.getObjectByName("wall-3")...)`.
- Pixels: needs `preserveDrawingBuffer: true` on `gl` for `readPixels`, or use `page.screenshot()` which captures the composited canvas without it. `readPixels` logs a harmless "GPU stall due to ReadPixels" warning.
- Clicking: project an object's world position with `vector.project(state.camera)` and the canvas `getBoundingClientRect()`, then `page.mouse.click(x, y)`. Verified R3F `onClick` fired. Note: clicking the projected centre of wall-3 selected wall-2, because in perspective an in-front wall covers it and R3F raycasts nearest-first regardless of opacity. Tests should click points with a clear line of sight, or assert the nearest object.
- Add `frameloop="demand"` later if idle rendering cost matters; then tests must `invalidate()` or wait for a frame.

## 3. drei helpers

All exist in drei 10.7.9 (checked in `node_modules/@react-three/drei/core/*.d.ts`): `OrbitControls`, `CameraControls`, `Edges`, `Outlines`, `Instances`/`Instance`, `Bvh`, `Line`, `Text`, `Detailed`; `Html` lives under `web/`.

- Camera: `OrbitControls` (`makeDefault` registers it as the default controls) is enough for view only; `CameraControls` (wraps `camera-controls`) adds smooth fit-to-bounds (`fitToBox`) and transitions, useful for "zoom to Level". Verified OrbitControls works with R3F events.
- `Edges`: child of a `<mesh>`; draws EdgesGeometry lines (verified rendering and working under translucent materials). Good for wall outlines.
- `Instances`: verified; use for repeated devices. Per-instance click events work through the `Instance` components.
- `Html`: see the bug above. Note `occlude` only occludes against given objects or `raycast`/`blending`; with translucent walls prefer no occlusion.
- `Bvh`: faster raycasting for click-to-select on many meshes (opt-in wrapper; not needed at house scale).

### Transparency sorting (three.js behaviour)

Source: three.js `Material.transparent` / `depthWrite` and `WebGLRenderer.sortObjects` (source read in `three@0.187.0`: `Material.js` defaults `transparent = false`, `depthWrite = true`; `WebGLRenderer.js` `sortObjects = true`) and the three.js manual's transparency notes. Behaviour: transparent objects render after opaque ones, sorted back-to-front by each object's **origin/centre distance to the camera, per object not per triangle**. With many translucent walls this causes:
- Wrong blend order for long thin boxes whose centres are ordered differently than their faces, flicker when orbiting.
- With `depthWrite: true` a nearer translucent wall hides farther ones (holes); with `depthWrite: false` order errors show as colour differences rather than holes.

Mitigations (cheap first): `transparent` + `depthWrite={false}` on walls (what the scratch scene used; renders without holes); give opaque things (floor slabs, roof, device meshes) opaque materials so they are drawn first; set `renderOrder` for layers (slabs < walls < devices markers); split very long walls into segments or one mesh per wall segment between Openings (which the Opening cuts need anyway); `polygonOffset` on coplanar faces to avoid z-fighting; if artefacts remain, consider `alphaToCoverage` (`Material.alphaToCoverage`, needs MSAA, dithered look) or a single merged mesh for all walls with one opacity. Order-independent transparency is not built into three.js or drei; not recommended for this size. I did not exhaustively measure artefacts, only confirmed the six-wall scene renders non-blank.

## 4. Testing in jsdom

What I ran (`vitest run`, jsdom 31, `@react-three/test-renderer@9.1.1`, @testing-library/react 16.3.3): 

- `ReactThreeTestRenderer.create(<Walls/>)` works in jsdom with no WebGL: `r.scene.findAll(n => n.type === "Mesh")` returned 3, `instance.material.opacity` read back `0.4`, `await r.fireEvent(node, "click")` invoked the R3F `onClick` handler, `r.toGraph()` gives a serialisable tree for snapshots. Passed (2/2 tests, 483 ms).
- `render(<Canvas>…</Canvas>)` with Testing Library in jsdom throws `This browser does not support ResizeObserver out of the box` (from react-use-measure); polyfilling gets further but there is no WebGL context in jsdom, so the Canvas path is not meaningful there.

Recommended split:
1. Pure logic (engine to 3D geometry data: wall boxes, Opening cuts, slab polygons) in plain Vitest with no three.js at all; this is where most 3D correctness lives.
2. Scene components that take plain data and return meshes: test with `@react-three/test-renderer` (mesh counts, names, positions, material opacity, click-to-select via `fireEvent`).
3. Real rendering, orbit, picking by pixel/screen position: Playwright e2e on headless Chromium with an `onCreated` test hook, as in section 2. Keep a small number of these (they are slower).
4. UI around the canvas (selection panel, level switcher) with ordinary Testing Library; mock or skip `<Canvas>` there.

## Sources

- Package metadata and peer dependencies: `npm view @react-three/fiber|@react-three/drei|@react-three/test-renderer|three|@types/three` (npm registry, 2026-11-30).
- Spec v0.2 Architecture table: `docs/Wirepath — Spec v0.2.md` lines 42-44.
- drei Html issue: https://github.com/pmndrs/drei/issues/2867
- drei `Html` source and typings as installed: `node_modules/@react-three/drei/web/Html.js`, `Html.d.ts`.
- three.js source as installed (`three@0.187.0`): `src/materials/Material.js`, `src/renderers/WebGLRenderer.js`.
- R3F: https://r3f.docs.pmnd.rs ; drei: https://drei.docs.pmnd.rs ; test-renderer: https://github.com/pmndrs/react-three-fiber/tree/master/packages/test-renderer ; three.js manual (transparency / materials): https://threejs.org/docs/#api/en/materials/Material ; Playwright browser launch args: https://playwright.dev/docs/api/class-browsertype#browser-type-launch
- Experiments: scratch project `/tmp/r3f-check` (not committed), scripts `check.mjs` (flags matrix), `probe.mjs`/`probe2.mjs` (Html), `src/scene.test.tsx` (test-renderer).
