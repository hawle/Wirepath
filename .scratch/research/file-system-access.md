# Research: File System Access API in practice

Ticket: hawle/Wirepath#21 (parent #19, blocks #29). Researched 2026-11-29.

**Question:** Can Wirepath rely on the File System Access API to open and save a project folder (`plan.json` + `snapshots/`)? Which browsers support it, do directory handles survive a reload (IndexedDB), how is permission re-granted, is OPFS an alternative, and which zip library suits the download/upload fallback?

## TL;DR

- **Folder open/save with writes to the user's disk works only in Chromium** (Chrome/Edge 86+, Chrome Android 132+). Firefox and Safari do not ship `showDirectoryPicker` and their vendors have formally rejected it. Plan for that to stay true.
- **Handles survive a reload** because they are serializable and can go in IndexedDB. **Permission does not survive by default.** After the last tab of the origin closes, the app must call `requestPermission()` inside a click. Chrome 122+ offers "Allow on every visit", and installed PWAs keep the permission automatically.
- **OPFS is supported everywhere, but it does not replace a project folder.** The user cannot see or browse it, and the browser can evict it. At most it could serve as a scratch or autosave cache.
- **Zip fallback: use fflate.** It has zero dependencies, ships its own TS types, is MIT licensed and tree-shakable (about 8 kB for zip plus unzip), and offers sync, async and streaming APIs. JSZip is larger, has dependencies and is less maintained. zip.js is well maintained but is about 7x larger than we need.
- Fallback browsers can also *open* an unzipped project folder read-only with `<input type="file" webkitdirectory>`, which every engine supports.

## 1. Browser support (MDN browser-compat-data 8.1.11, 2026-11-26)

Source: `@mdn/browser-compat-data` `data.json` (v8.1.11, timestamp 2026-11-26), the data behind MDN's compat tables.

| API | Chrome | Edge | Firefox | Safari (macOS / iOS) | Chrome Android |
|---|---|---|---|---|---|
| `window.showDirectoryPicker()` | 86 | 86 | no | no | 132 |
| `window.showOpenFilePicker()` | 86 | 86 | no | no | 132 |
| `FileSystemHandle.queryPermission()` / `requestPermission()` | 86 | 86 | no | no | 109 |
| `FileSystemFileHandle.createWritable()` | 86 | 86 | 111 | 26 | 109 |
| `navigator.storage.getDirectory()` (OPFS) | 86 | 86 | 111 | 15.2 | 109 |
| `FileSystemFileHandle.createSyncAccessHandle()` (OPFS, workers only) | 102 | 102 | 111 | 15.2 | 109 |
| `FileSystemDirectoryHandle.entries()` / `getFileHandle()` | 86 | 86 | 111 | 15.2 | 109 |
| `<input webkitdirectory>` + `File.webkitRelativePath` | 7 / 13 | 13 | 50 | 11.1 (iOS 18.4) | 132 |

- MDN marks `createWritable()` as **Baseline 2025** ("Since September 2025, this feature works across the latest devices and browser versions"). In Firefox and Safari it only helps with OPFS handles, because those browsers have no way to obtain a handle to a real disk folder. ([MDN createWritable](https://developer.mozilla.org/en-US/docs/Web/API/FileSystemFileHandle/createWritable))
- MDN marks `showDirectoryPicker` as experimental and **not Baseline**. It requires a secure context and transient user activation, and it throws `SecurityError` when called without a user gesture. ([MDN showDirectoryPicker](https://developer.mozilla.org/en-US/docs/Web/API/Window/showDirectoryPicker))
- Chrome's own article says the API "is supported on most Chromium browsers" and that Brave supports it only behind a flag. ([Chrome for Developers: File System Access](https://developer.chrome.com/docs/capabilities/web-apis/file-system-access))

### Will Firefox or Safari ship it? No sign of it.

- **Mozilla:** position **negative** (label added 2024-09-13). The 2020 thread argued it should be marked harmful. ([mozilla/standards-positions#154](https://github.com/mozilla/standards-positions/issues/154))
- **WebKit:** position **oppose** (2023), on security grounds. annevk wrote that they "don't see a way to grant write access to the end user's local file system in a way that safeguards the end user's interests", though "allowing usage of the new APIs for read access makes sense". ([WebKit/standards-positions#28](https://github.com/WebKit/standards-positions/issues/28))
- **Standards split:** the WHATWG **File System** standard defines handles, `createWritable`, the sync access handle and OPFS (`navigator.storage.getDirectory()`). This is the cross-browser part. ([fs.spec.whatwg.org](https://fs.spec.whatwg.org/)) The pickers and `queryPermission`/`requestPermission` live only in the **WICG File System Access** draft, "not a W3C Standard nor … on the W3C Standards Track" (Draft CG Report, 2025-10-10). ([wicg.github.io/file-system-access](https://wicg.github.io/file-system-access/))

## 2. Persisting directory handles and re-granting permission

**Handles can be stored.** "FileSystemHandle objects are serializable objects". Serialization stores origin and locator, and deserializing on another origin throws `DataCloneError` ([WHATWG File System](https://fs.spec.whatwg.org/)). Chrome's guide stores handles in IndexedDB (via `idb-keyval`) to build a recent-files list ([Chrome guide](https://developer.chrome.com/docs/capabilities/web-apis/file-system-access)).

**Permission is stored separately and expires:**

- By default the site keeps access "until all tabs for its origin are closed". After that "permissions are not always persisted between sessions", so the app must re-check every time it takes a handle out of IndexedDB. ([Chrome guide](https://developer.chrome.com/docs/capabilities/web-apis/file-system-access))
- **The pattern:** call `handle.queryPermission({mode: 'readwrite'})`. If the result is not `'granted'`, call `handle.requestPermission({mode: 'readwrite'})`. Passing `readwrite` covers read and write with one prompt. ([MDN requestPermission](https://developer.mozilla.org/en-US/docs/Web/API/FileSystemHandle/requestPermission))
- **User activation:** `requestPermission()` throws `SecurityError` without transient activation ("If global does not have transient activation, then throw a 'SecurityError'"). That includes calls from a worker. `queryPermission()` has no such requirement. ([WICG spec §2.2–2.3](https://wicg.github.io/file-system-access/), [MDN](https://developer.mozilla.org/en-US/docs/Web/API/FileSystemHandle/requestPermission)) **Consequence:** the app cannot silently reopen the last project on load. It can call `queryPermission` on load, and if the answer is `'prompt'` it shows an "Open <project>" button whose click calls `requestPermission`.
- **Persistent permissions (Chrome 122+):** when an app calls `requestPermission()` on a handle restored from IndexedDB, Chrome shows a three-way prompt: *Allow this time / Allow on every visit / Don't allow*. "Allow on every visit" grants "indefinite access unless access is revoked". "Installed apps will automatically persist permissions once the user grants access", with no prompt at all. After three or more dismissals, Chrome goes back to the ordinary prompt. Immediate reloads do not show the prompt. It appears only after all tabs have been closed. No API change is involved. ([Chrome blog: persistent permissions](https://developer.chrome.com/blog/persistent-permissions-for-the-file-system-access-api))
- Chrome may also revoke access automatically after a tab has been in the background for a while. Calling `requestPermission()` again handles that case. (Same source.)

## 3. Origin Private File System (OPFS) as an alternative

- **Supported in every engine:** Chrome 86, Firefox 111, Safari 15.2 (table above). It is the WHATWG part of the standard.
- **Not visible to the user:** it is private to the origin, and Chrome's guide says its contents are not intended to be user accessible and may not map to ordinary files on disk ([Chrome guide](https://developer.chrome.com/docs/capabilities/web-apis/file-system-access)). A user cannot put it under git, back it up or open it in an editor. That defeats the reason ADR 0002 chose plain JSON in a folder.
- **Evictable:** OPFS counts toward origin quota alongside IndexedDB and Cache. Under the default "best-effort" mode, eviction deletes *all* of an origin's data at once. `navigator.storage.persist()` exempts the origin from eviction under storage pressure. Safari, with tracking prevention on, deletes script-created data after 7 days without user interaction, and MDN does not say whether `persist()` protects against that. ([MDN storage quotas](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria))
- **Verdict:** do not use OPFS as the project's home. It could later serve as an autosave or crash-recovery buffer in Firefox and Safari, between zip downloads, as long as the UI never presents it as saved.

## 4. Zip library for the fallback

Data from the npm registry, npm downloads API, Bundlephobia and GitHub API, all queried 2026-11-29.

| | fflate | JSZip | @zip.js/zip.js | client-zip |
|---|---|---|---|---|
| Latest | 0.8.3 (2026-05-16) | 3.10.2 (2026-09-08) | 2.25.1 (2026-11-29) | 2.5.1 (2026-09-14) |
| License | MIT | MIT or GPL-3.0+ | BSD-3-Clause | MIT |
| Runtime deps | none | pako, lie, setimmediate, readable-stream | none | none |
| Full bundle min / gzip | 32.0 / 12.1 kB | 96.7 / 28.4 kB | 220.5 / 92.1 kB | 6.6 / 2.7 kB |
| Tree-shaken zip+unzip | about 8 kB min (README: ZIP compress 7 kB, decompress 5 kB, shared code) | not tree-shakable | partial | zip only |
| Types | bundled | bundled | bundled | bundled |
| Streaming | yes (`Zip`/`Unzip` stream classes) | read: no, write: `generateInternalStream` | yes (Web Streams) | yes (write only) |
| Async / worker | yes (`zip`/`unzip` run in workers) | promise API, main thread | yes (web workers) | n/a |
| Weekly downloads | 156 M | 69 M | 8.4 M | 1.9 M |
| Repo activity | last commit 2026-05-16, 61 open issues | last commit 2026-09-09, 394 open issues | last commit 2026-11-29, 1 open issue | n/a |

Sources: [fflate README](https://github.com/101arrowz/fflate), npm registry (`registry.npmjs.org/<pkg>`), `api.npmjs.org/downloads/point/last-week/<pkg>`, `bundlephobia.com/api/size`, GitHub repos [101arrowz/fflate](https://github.com/101arrowz/fflate), [Stuk/jszip](https://github.com/Stuk/jszip), [gildas-lormeau/zip.js](https://github.com/gildas-lormeau/zip.js).

**Pick fflate.** A Wirepath project is a few small JSON files (a house plan plus snapshots, well under a few MB), so streaming and workers are not needed. `zipSync(files)` / `unzipSync(bytes)` work directly on `Record<path, Uint8Array>`, which already matches the engine's byte-based `Folder`. fflate is the smallest library that does both directions, has no dependencies and works the same in Node, which matters for engine tests. client-zip is smaller but cannot unzip. zip.js is the most actively maintained, but it targets large and encrypted archives we will never handle. JSZip pulls in four dependencies and has a large backlog of open issues.

## 5. Mapping onto the engine's `Folder` interface

`packages/engine/src/folder.ts` defines `read(path) → Uint8Array | undefined`, `write(path, content)` and `list(prefix) → sorted string[]`, with relative `/`-separated paths and files only. All three implementations below fit this interface without changes:

- **Browser folder (Chromium), `createDirectoryHandleFolder(root: FileSystemDirectoryHandle)`:**
  - `read`: walk the segments with `getDirectoryHandle(seg)`, then call `getFileHandle(name)`, `getFile()` and `arrayBuffer()`. Map a `NotFoundError` DOMException to `undefined`.
  - `write`: call `getDirectoryHandle(seg, {create: true})` for each segment, then `getFileHandle(name, {create: true})`, `createWritable()`, `write(content)` and `close()`. The browser writes to a temporary file and swaps it in on `close()`, so each file write is atomic ([MDN createWritable](https://developer.mozilla.org/en-US/docs/Web/API/FileSystemFileHandle/createWritable)). Concurrent writers from two tabs give last-close-wins.
  - `list`: recurse with `entries()`, build the paths, filter by prefix and sort.
  - The same code works on an OPFS root (`navigator.storage.getDirectory()`) in every browser.
- **Zip (all browsers):** on upload, `unzipSync(new Uint8Array(await file.arrayBuffer()))` populates a memory folder (the existing `createMemoryFolder` is enough). "Save" calls `zipSync` on all files and triggers an `<a download>` Blob download. Saving is explicit, so the UI must show an unsaved-changes state.
- **Read-only folder open (all browsers):** `<input type="file" webkitdirectory>` returns `File`s carrying `webkitRelativePath`. Strip the top folder name and load them into a memory folder. This lets Firefox and Safari users open an unzipped project folder (for example, a git checkout), but saving still goes through a zip download.
- **Permission is outside the interface.** `queryPermission`/`requestPermission` belong in the UI layer that produces the `Folder` (the "open recent" flow), not in `Folder` itself. A `write` that fails with `NotAllowedError` should surface as "re-grant access".

## Recommendation

Implement the File System Access path as the primary save target **only where `'showDirectoryPicker' in window`**, which in practice means desktop Chrome and Edge. Store the root `FileSystemDirectoryHandle` in IndexedDB for "recent projects". On load, check `queryPermission`, and re-grant through a button click that calls `requestPermission({mode: 'readwrite'})`. Chrome 122+ and an installed PWA make that click rare. Treat **zip upload/download with fflate** as a fully supported path, not a degraded one: Firefox and Safari have formally declined the picker API, so that is how those users will always work. Add `<input webkitdirectory>` as a read-only "open folder" convenience. Keep OPFS out of v1. If crash recovery is needed later, it can serve as an autosave buffer without ever being labelled as saved.
