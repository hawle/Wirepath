import {
  applyEdit as engineApplyEdit,
  EditError,
  type Edit,
  type Plan,
  roomMerges,
  sameContent,
  type Project,
  type RoomMerge,
  type SnapshotInfo,
} from "@wirepath/engine";
import { t } from "../messages/t.ts";
import { createStore, useStore } from "zustand";
import type { MessageKey } from "../messages/t.ts";
import { DiskChangedError } from "../storage/folderStorage.ts";
import type { StorageMode } from "../storage/mode.ts";
import { moveToFolder, pickDirectory } from "../storage/openFolder.ts";
import { describeSaveError as reasonOf } from "../storage/saveError.ts";
import { railGroups, type Mode, type ToolId } from "../keymap/registry.ts";
import { view3dStore } from "../view3d/view3dStore.ts";
import { levelBounds } from "../canvas/geometry.ts";
import {
  INITIAL_VIEW,
  fitView,
  panBy,
  revealPoint,
  zoomAt,
  type Bounds,
  type Point,
  type Size,
  type View,
} from "../view/matrix.ts";
import {
  beginGesture,
  cancelGesture,
  canRedo,
  canUndo,
  createHistory,
  endGesture,
  previewGesture,
  redo,
  undo,
  type History,
} from "./history.ts";
import { isTopLevel, newLevelAbove, sortedLevels, stepLevel } from "./levels.ts";
import type { RoomSplit } from "./roomSplit.ts";
import { prune, withWholeGroups, type SelectionItem } from "./selection.ts";

/** Pixels kept free around the plan when it is fitted to the canvas. */
const FIT_PADDING = 48;

/** A point nearer than this many pixels to the canvas edge counts as off screen when revealing it. */
const REVEAL_MARGIN = 48;

/** How `saveToFolder` ended. */
export type SaveToFolderResult =
  | { readonly kind: "saved" }
  | { readonly kind: "cancelled" }
  | { readonly kind: "notEmpty" }
  | { readonly kind: "error"; readonly reason: string };

export interface OpenOptions {
  readonly storage?: StorageMode;
  readonly notice?: MessageKey;
  readonly unsaved?: boolean;
  /** The identity of a project being restored from its recovery copy; a new one is made otherwise. */
  readonly recoveryId?: string;
}

/**
 * The session: the open project and its Plan stack, the selection, the active tool and the view.
 * The view matrix is its own slice and is never part of the undo history.
 */
export interface Session {
  // Project and Plan stack
  /** The engine's Project, for saving and Snapshots; null on the start screen. */
  readonly project: Project | null;
  readonly history: History | null;
  /** The Plan on screen: the top of the undo stack. */
  readonly plan: Plan | null;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  /** `storage` says where the project is kept; `unsaved` opens it with work not yet saved (an upgraded plan). */
  openProject(project: Project, options?: OpenOptions): void;
  closeProject(): void;
  /** One undo step for a whole edit. */
  commitPlan(plan: Plan): void;
  /**
   * Apply an engine edit as one undo step. Returns null, or the engine's reason when it refused
   * the edit (the Plan and the history are then untouched). Every UI plan change goes through here.
   */
  applyEdit(edit: Edit): string | null;
  /** Counts the undo steps edits have made (not Undo or Redo): routing runs when it changes. */
  readonly editCount: number;
  /**
   * Apply an engine edit to `from` without a new undo step: the result takes `from`'s place
   * wherever it still is (the top of the stack, or the Plan an open gesture began from), so it
   * belongs to the step that made `from`. For results computed later (the routing Worker's Routes).
   * Returns the new Plan, or null when `from` is no longer there or the engine refused. With
   * `keepsSaved`, a `from` that is the saved Plan stays counted as saved (Routes worked out again
   * for a project just opened are not unsaved work).
   */
  foldIntoStep(from: Plan, edit: Edit, options?: { readonly keepsSaved?: boolean }): Plan | null;
  /** Add a Level on top of the top Level and go to it. One undo step. */
  addLevelAbove(): void;
  /** A gesture (a drag, a drawn shape) is one undo step: begin, preview as often as needed, end. */
  beginGesture(): void;
  previewPlan(plan: Plan): void;
  endGesture(): void;
  cancelGesture(): void;
  /**
   * Rooms the Plan on screen would merge (the edit or gesture took away the line between them),
   * while the user chooses: the gesture stays open, nothing is on the undo stack yet. Committing
   * an edit or ending a gesture that merges rooms stops here instead of making the step.
   */
  readonly pendingMerge: RoomMerge | null;
  /** Merge, keeping `keepId`, and make the step: the edit and the merge are one undo step. */
  confirmMerge(keepId: string): void;
  /** Do not merge: the whole gesture is reverted and adds nothing to the undo stack. */
  cancelMerge(): void;
  /**
   * A Room divider the user drew that cuts a room, while they choose which part keeps the room's
   * name and type: the gesture stays open, nothing is on the undo stack yet (like `pendingMerge`).
   */
  readonly pendingSplit: RoomSplit | null;
  /** Hold the open gesture while the user answers which part keeps the room. */
  holdSplit(split: RoomSplit): void;
  /** Choose the part (an index into `pendingSplit.parts`) that keeps the room. */
  setSplitKeep(index: number): void;
  /**
   * Make the divider with the chosen part keeping the room: one undo step. Returns the ID of the
   * first room made new, now selected, or null.
   */
  confirmSplit(): string | null;
  /** Do not split: the whole gesture is reverted and adds nothing to the undo stack. */
  cancelSplit(): void;
  undo(): void;
  redo(): void;

  // Saving: where the project is kept, and whether the Plan on screen has been saved
  readonly storage: StorageMode | null;
  /** The open project's identity, which names its recovery copy; null on the start screen. */
  readonly projectKey: string | null;
  /** The Plan as last saved; null when the project was opened with unsaved work. */
  readonly savedPlan: Plan | null;
  /** Why the last save failed, shown as "Not saved: <reason>"; null when it worked. */
  readonly saveError: string | null;
  /** A one-off message above the canvas (e.g. "Upgraded..."), until it is dismissed. */
  readonly notice: MessageKey | null;
  /** A save is under way. */
  readonly saving: boolean;
  /** Folder mode: plan.json changed on disk behind the app's back; autosave waits for a choice. */
  readonly diskChanged: boolean;
  /**
   * Save the top of the undo stack through the storage mode: zip mode downloads the .zip, folder
   * mode writes plan.json now (autosave calls this too). A save asked for during another one waits.
   */
  saveProject(): Promise<void>;
  /** After a failed save (folder mode): ask for folder access again, then save. Call from a click. */
  retrySave(): Promise<void>;
  /** After "changed on disk": read plan.json again. The Working state and the undo stack are replaced. */
  reloadFromDisk(): Promise<void>;
  /** After "changed on disk": save over what is on disk. */
  keepMine(): Promise<void>;
  /** Download the project as a .zip: zip mode saves it, folder mode zips the folder with the current Plan. */
  downloadZip(): Promise<void>;
  /**
   * Zip project only: let the user pick an empty folder (call from a click), write the whole
   * project into it, and carry on as a folder project (autosave, recent project). The result says
   * what happened; a cancelled pick or a refused folder leaves the zip project as it was.
   */
  saveToFolder(): Promise<SaveToFolderResult>;
  /**
   * What a download or a Snapshot waits for first: the routing run under way (`connectRouting`
   * sets it), so it holds the last edit's Routes, and the result is not lost when a Snapshot
   * replaces the Plan it was routed for.
   */
  setUntilRouted(wait: () => Promise<void>): void;
  dismissNotice(): void;

  // Snapshots
  /** All Snapshots as last read from the Folder (oldest first); see `refreshSnapshots`. */
  readonly snapshots: readonly SnapshotInfo[];
  /** The Snapshot the Working state came from, with the plan it holds; null if none or not read yet. */
  readonly snapshotSource: { readonly id: string; readonly plan: Plan } | null;
  /** Read the Snapshot list (and the source Snapshot's plan) from the Folder. */
  refreshSnapshots(): Promise<void>;
  /**
   * Save the top of the undo stack as a new Snapshot. Not an undo step. Returns null, or the reason
   * it could not be taken.
   */
  takeSnapshot(name: string): Promise<string | null>;
  /**
   * Replace the Working state with a Snapshot (current work is kept by the engine as "Before
   * restoring <name>") and clear the undo stack. Returns null, or the reason it failed.
   */
  restoreSnapshot(id: string): Promise<string | null>;

  // Selection
  readonly selection: readonly SelectionItem[];
  /** Select these; a device in a Device group brings its whole group (`withWholeGroups`). */
  select(items: readonly SelectionItem[]): void;
  clearSelection(): void;

  // Active Level, mode and tool
  readonly activeLevelId: string | null;
  readonly mode: Mode;
  readonly tool: ToolId;
  /** Space is held: the canvas pans like the Pan tool. */
  readonly spaceHeld: boolean;
  setActiveLevel(id: string): void;
  setMode(mode: Mode): void;
  stepLevel(direction: 1 | -1): void;
  setTool(tool: ToolId): void;
  setSpaceHeld(held: boolean): void;
  /** Esc: disarm the tool, then clear the selection. */
  cancel(): void;

  // Shortcut sheet
  readonly shortcutsOpen: boolean;
  setShortcutsOpen(open: boolean): void;

  // View
  readonly view: View;
  /** The canvas size in pixels, once it has one. */
  readonly viewport: Size | null;
  /** The view still has to be fitted to the Level, which waits for the canvas size. */
  readonly needsFit: boolean;
  setViewport(size: Size): void;
  panBy(dx: number, dy: number): void;
  zoomAt(anchor: Point, factor: number): void;
  /** Pan to a plan point if it is off screen (a Warning row); the zoom stays. */
  reveal(point: Point): void;
  /** Zoom about the middle of the canvas. */
  zoomBy(factor: number): void;
  fit(): void;
  /** Fit the view to a box in plan mm (the Underlay, which has no Wall faces to fit to yet). */
  fitTo(bounds: Bounds): void;
}

const emptySession = {
  project: null,
  history: null,
  plan: null,
  canUndo: false,
  canRedo: false,
  editCount: 0,
  storage: null,
  projectKey: null,
  savedPlan: null,
  saveError: null,
  saving: false,
  diskChanged: false,
  notice: null,
  snapshots: [] as readonly SnapshotInfo[],
  snapshotSource: null,
  selection: [] as readonly SelectionItem[],
  activeLevelId: null,
  mode: "floor" as Mode,
  tool: "select" as ToolId,
  spaceHeld: false,
  shortcutsOpen: false,
  pendingMerge: null,
  pendingSplit: null,
  view: INITIAL_VIEW,
  viewport: null,
  needsFit: false,
};

const fromHistory = (history: History) => ({
  history,
  plan: history.present,
  canUndo: canUndo(history),
  canRedo: canRedo(history),
});

const toolsOf = (mode: Mode): ToolId[] =>
  railGroups(mode).flatMap((group) => group.flatMap((b) => (b.tool === undefined ? [] : [b.tool])));

const fittedTo = (plan: Plan | null, levelId: string | null, viewport: Size): View =>
  fitView(plan === null || levelId === null ? null : levelBounds(plan, levelId), viewport, FIT_PADDING);

export function createSessionStore() {
  return createStore<Session>()((set, get) => {
    /** After the Plan changes: keep the selection and the position valid in the new Plan. */
    const settle = (history: History): Partial<Session> => {
      const plan = history.present;
      const state = get();
      const levelExists = plan.levels.some((l) => l.id === state.activeLevelId);
      const activeLevelId = levelExists ? state.activeLevelId : (sortedLevels(plan)[0]?.id ?? null);
      const mode = state.mode === "attic" && isTopLevel(plan, activeLevelId) ? "attic" : "floor";
      return {
        ...fromHistory(history),
        selection: prune(plan, state.selection),
        activeLevelId,
        mode,
        tool: mode === state.mode ? state.tool : "select",
      };
    };
    let untilRouted = (): Promise<void> => Promise.resolve();
    /** Saves and Snapshot writes run one at a time: a second one waits for the first. */
    let queue: Promise<unknown> = Promise.resolve();
    const serialized = <T>(job: () => Promise<T>): Promise<T> => {
      const run = queue.then(job);
      queue = run.catch(() => {});
      return run;
    };
    /** The steps of a save. */
    const writeProject = async () => {
      const { project, history, storage } = get();
      if (project === null || history === null) return;
      // The top of the undo stack; an open gesture counts as not yet done.
      const plan = history.gestureBase ?? history.present;
      set({ saving: true });
      try {
        project.setPlan(plan);
        if (storage?.kind === "folder") await storage.beforeSave();
        await project.save();
        await storage?.flush(project);
        // Only if this project is still the open one: it may have been closed during the save.
        if (get().project === project) set({ savedPlan: plan, saveError: null, saving: false });
      } catch (e) {
        if (get().project !== project) return;
        if (e instanceof DiskChangedError) set({ diskChanged: true, saving: false });
        else set({ saveError: reasonOf(e), saving: false });
      }
    };
    /**
     * End the open gesture as one step, unless it merges rooms the Plan it began from kept apart:
     * then the gesture stays open and the merge waits for the user (`pendingMerge`).
     */
    const finishGesture = (history: History) => {
      const base = history.gestureBase;
      const merge =
        base === null || base === history.present ? undefined : roomMerges(history.present, base)[0];
      // The selection stays as it was: a cancel brings back what the edit removed.
      if (merge !== undefined) set({ ...fromHistory(history), pendingMerge: merge });
      else {
        const ended = endGesture(history);
        const stepped = ended.past !== history.past;
        set({
          ...settle(ended),
          pendingMerge: null,
          ...(stepped ? { editCount: get().editCount + 1 } : {}),
        });
      }
    };
    const withHistory = (change: (h: History) => History) => () => {
      const history = get().history;
      if (history !== null) set(settle(change(history)));
    };

    /**
     * Run a Snapshot change (take or restore) on the Project, from the top of the undo stack. The
     * Project then holds the new Working state (counters, last-Snapshot pointer), which goes onto
     * the stack without making a step; a restore clears the stack instead.
     */
    const changeSnapshots = (
      change: (project: Project) => Promise<unknown>,
      clearsHistory: boolean,
    ): Promise<string | null> => serialized(() => runSnapshotChange(change, clearsHistory));
    const runSnapshotChange = async (
      change: (project: Project) => Promise<unknown>,
      clearsHistory: boolean,
    ): Promise<string | null> => {
      const { project, history, storage } = get();
      if (project === null || history === null) return null;
      try {
        project.setPlan(history.gestureBase ?? history.present);
        // plan.json is rewritten too: not over a change made on disk without asking.
        if (storage?.kind === "folder") await storage.beforeSave();
        await change(project);
        await storage?.afterSnapshotWrite?.(project);
      } catch (e) {
        if (e instanceof DiskChangedError && get().project === project) set({ diskChanged: true });
        return reasonOf(e);
      }
      // The project may have been closed, or the stack changed, while the Snapshot was written.
      const now = get();
      if (now.project !== project || now.history === null) return null;
      const next = clearsHistory
        ? createHistory(project.plan)
        : { ...cancelGesture(now.history), present: project.plan };
      set({
        ...settle(next),
        ...(storage?.afterSnapshotWrite === undefined ? {} : { savedPlan: project.plan, saveError: null }),
      });
      await get().refreshSnapshots();
      return null;
    };

    return {
      ...emptySession,

      openProject(project, options = {}) {
        set({
          ...emptySession,
          project,
          storage: options.storage ?? null,
          projectKey: options.recoveryId ?? crypto.randomUUID(),
          savedPlan: options.unsaved === true ? null : project.plan,
          notice: options.notice ?? null,
          ...fromHistory(createHistory(project.plan)),
          activeLevelId: sortedLevels(project.plan)[0]?.id ?? null,
          needsFit: true,
        });
      },
      closeProject() {
        set(emptySession);
      },
      async saveProject() {
        // Zip mode downloads: with the last edit's Routes. (Folder autosave runs again when they arrive.)
        if (get().storage?.kind === "zip") await untilRouted();
        return serialized(writeProject);
      },
      setUntilRouted(wait) {
        untilRouted = wait;
      },
      async retrySave() {
        const { project, storage } = get();
        if (project === null) return;
        try {
          if (storage?.kind === "folder") await storage.reauthorize();
        } catch (e) {
          if (get().project === project) set({ saveError: reasonOf(e) });
          return;
        }
        await get().saveProject();
      },
      async reloadFromDisk() {
        const { project, storage } = get();
        if (project === null || storage?.kind !== "folder") return;
        try {
          const reloaded = await storage.reload();
          if (get().project !== project) return;
          set({
            ...settle(createHistory(reloaded.plan)),
            project: reloaded,
            savedPlan: reloaded.plan,
            saveError: null,
            diskChanged: false,
          });
        } catch (e) {
          if (get().project === project) set({ saveError: reasonOf(e) });
        }
      },
      async keepMine() {
        const { project, storage } = get();
        if (project === null || storage?.kind !== "folder") return;
        try {
          await storage.keepMine();
        } catch (e) {
          if (get().project === project) set({ saveError: reasonOf(e) });
          return;
        }
        if (get().project !== project) return;
        set({ diskChanged: false });
        await get().saveProject();
      },
      async downloadZip() {
        await untilRouted();
        const { project, history, storage } = get();
        if (project === null || history === null) return;
        if (storage?.kind !== "folder") return get().saveProject();
        try {
          project.setPlan(history.gestureBase ?? history.present);
          await storage.downloadZip(project);
        } catch (e) {
          if (get().project === project) set({ saveError: reasonOf(e) });
        }
      },
      async saveToFolder() {
        const zipProject = () => {
          const { project, history, storage } = get();
          return project === null ||
            history === null ||
            storage?.kind !== "zip" ||
            storage.folder === undefined
            ? null
            : { project, history, folder: storage.folder };
        };
        if (zipProject() === null) return { kind: "error", reason: t("saveToFolder.notZip") };
        // The picker opens first, straight from the click: after a wait for the Routes the click's
        // user activation could have lapsed and the browser would refuse the picker.
        let handle;
        try {
          handle = await pickDirectory();
        } catch (e) {
          return { kind: "error", reason: reasonOf(e) };
        }
        if (handle === undefined) return { kind: "cancelled" };
        await untilRouted();
        const open = zipProject();
        if (open === null) return { kind: "cancelled" };
        const { project, history, folder } = open;
        const plan = history.gestureBase ?? history.present;
        const moved = await moveToFolder(handle, folder, project, plan);
        if (moved.kind === "notEmpty") return moved;
        if (moved.kind === "error") return { kind: "error", reason: reasonOf(moved.error) };
        // The project may have been closed while the folder was written.
        if (get().project !== project) return { kind: "cancelled" };
        set({ project: moved.project, storage: moved.storage, savedPlan: plan, saveError: null });
        return { kind: "saved" };
      },
      dismissNotice: () => set({ notice: null }),
      async refreshSnapshots() {
        const { project, plan } = get();
        if (project === null || plan === null) return;
        try {
          const snapshots = await project.listSnapshots();
          const sourceId = project.plan.lastSnapshotId;
          const snapshotSource =
            sourceId === undefined ? null : { id: sourceId, plan: await project.snapshotPlan(sourceId) };
          if (get().project === project) set({ snapshots, snapshotSource });
        } catch (e) {
          if (get().project === project) set({ saveError: reasonOf(e) });
        }
      },
      async takeSnapshot(name) {
        const trimmed = name.trim();
        if (trimmed === "") return t("snapshots.nameRequired");
        await untilRouted();
        return changeSnapshots((project) => project.createSnapshot(trimmed), false);
      },
      restoreSnapshot: (id) => changeSnapshots((project) => project.restoreSnapshot(id), true),
      commitPlan(plan) {
        const history = get().history;
        if (history !== null) finishGesture(previewGesture(beginGesture(history), plan));
      },
      applyEdit(edit) {
        const { plan } = get();
        if (plan === null) return null;
        try {
          get().commitPlan(engineApplyEdit(plan, edit));
          return null;
        } catch (e) {
          if (e instanceof EditError) return e.message;
          throw e;
        }
      },
      foldIntoStep(from, edit, options = {}) {
        const history = get().history;
        if (history === null || (history.present !== from && history.gestureBase !== from)) return null;
        let next: Plan;
        try {
          next = engineApplyEdit(from, edit);
        } catch (e) {
          if (e instanceof EditError) return null;
          throw e;
        }
        if (next === from) return from;
        const { savedPlan } = get();
        set({
          ...settle({
            ...history,
            present: history.present === from ? next : history.present,
            gestureBase: history.gestureBase === from ? next : history.gestureBase,
          }),
          ...(options.keepsSaved === true && savedPlan === from ? { savedPlan: next } : {}),
        });
        return next;
      },
      addLevelAbove() {
        const { plan } = get();
        if (plan === null) return;
        const known = new Set(plan.levels.map((l) => l.id));
        const name = t("level.newName", { n: plan.levels.length + 1 });
        if (get().applyEdit({ type: "addLevel", level: newLevelAbove(plan, name) }) !== null) return;
        const added = get().plan!.levels.find((l) => !known.has(l.id));
        if (added !== undefined) get().setActiveLevel(added.id);
      },
      beginGesture: withHistory(beginGesture),
      previewPlan: (plan) => withHistory((h) => previewGesture(h, plan))(),
      endGesture() {
        const history = get().history;
        if (history !== null) finishGesture(history);
      },
      cancelGesture: withHistory(cancelGesture),
      confirmMerge(keepId) {
        const { history, pendingMerge } = get();
        if (history === null || pendingMerge === null) return;
        const merged = engineApplyEdit(history.present, {
          type: "mergeRooms",
          keepId,
          spaceIds: [...pendingMerge.spaceIds],
        });
        finishGesture(previewGesture(history, merged));
      },
      cancelMerge() {
        const history = get().history;
        set({ pendingMerge: null });
        if (history !== null) set(settle(cancelGesture(history)));
      },
      holdSplit: (split) => set({ pendingSplit: split }),
      setSplitKeep(index) {
        const { pendingSplit } = get();
        if (pendingSplit !== null && index >= 0 && index < pendingSplit.parts.length)
          set({ pendingSplit: { ...pendingSplit, keep: index } });
      },
      confirmSplit() {
        const { history, pendingSplit } = get();
        const base = history?.gestureBase ?? null;
        if (history === null || base === null || pendingSplit === null) return null;
        const { edit, parts, keep } = pendingSplit;
        const made = engineApplyEdit(base, {
          type: "addRoomDivider",
          levelId: edit.levelId,
          polyline: edit.polyline.map((q) => ({ x: q.x, y: q.y })),
          keepPoint: parts[keep]!.point,
        });
        set({ pendingSplit: null });
        finishGesture(previewGesture(history, made));
        const known = new Set(base.spaces.map((s) => s.id));
        const room = made.spaces.find((s) => !known.has(s.id) && s.kind === "room");
        if (room !== undefined) set({ selection: [{ kind: "space", id: room.id }] });
        return room?.id ?? null;
      },
      cancelSplit() {
        const history = get().history;
        set({ pendingSplit: null });
        if (history !== null) set(settle(cancelGesture(history)));
      },
      undo: withHistory(undo),
      redo: withHistory(redo),

      select: (selection) => set({ selection: withWholeGroups(get().plan, selection) }),
      clearSelection: () => set({ selection: [] }),

      setActiveLevel(id) {
        const { plan } = get();
        if (plan === null || !plan.levels.some((l) => l.id === id)) return;
        set({ activeLevelId: id, mode: "floor", tool: "select", selection: [] });
      },
      setMode(mode) {
        const { plan, activeLevelId } = get();
        if (plan === null || mode === get().mode) return;
        if (mode === "attic" && !isTopLevel(plan, activeLevelId)) return;
        set({ mode, tool: "select", selection: [] });
      },
      stepLevel(direction) {
        const { plan, activeLevelId, mode } = get();
        if (plan === null) return;
        const next = stepLevel(plan, { levelId: activeLevelId, mode }, direction);
        if (next.levelId === activeLevelId && next.mode === mode) return;
        set({ activeLevelId: next.levelId, mode: next.mode, tool: "select", selection: [] });
      },
      setTool(tool) {
        if (!toolsOf(get().mode).includes(tool)) return;
        // Drawing an Attic area needs the areas in view: arming a drawing tool turns the switch on.
        if (tool === "trunk" || tool === "avoid" || tool === "keepOut")
          view3dStore.getState().setAtticAreas(true);
        set({ tool, selection: tool === get().tool ? get().selection : [] });
      },
      setSpaceHeld: (spaceHeld) => set({ spaceHeld }),
      cancel() {
        if (get().tool !== "select") set({ tool: "select" });
        else set({ selection: [] });
      },

      setShortcutsOpen: (shortcutsOpen) => set({ shortcutsOpen }),

      setViewport(viewport) {
        const { needsFit, plan, activeLevelId, view, viewport: before } = get();
        if (needsFit) set({ viewport, needsFit: false, view: fittedTo(plan, activeLevelId, viewport) });
        // A resize (the window, or the 2D / 3D divider) keeps the zoom and the plan point at the centre.
        else if (before === null) set({ viewport });
        else
          set({
            viewport,
            view: panBy(view, (viewport.width - before.width) / 2, (viewport.height - before.height) / 2),
          });
      },
      panBy: (dx, dy) => set({ view: panBy(get().view, dx, dy) }),
      zoomAt: (anchor, factor) => set({ view: zoomAt(get().view, anchor, factor) }),
      reveal(point) {
        const { viewport, view } = get();
        if (viewport !== null) set({ view: revealPoint(view, viewport, point, REVEAL_MARGIN) });
      },
      zoomBy(factor) {
        const { viewport, view } = get();
        const centre = viewport === null ? { x: 0, y: 0 } : { x: viewport.width / 2, y: viewport.height / 2 };
        set({ view: zoomAt(view, centre, factor) });
      },
      fit() {
        const { viewport, plan, activeLevelId } = get();
        if (viewport === null) set({ needsFit: true });
        else set({ view: fittedTo(plan, activeLevelId, viewport) });
      },
      fitTo(bounds) {
        const { viewport } = get();
        if (viewport !== null) set({ view: fitView(bounds, viewport, FIT_PADDING) });
      },
    };
  });
}

/** The Working state differs from the Snapshot it came from (false when it came from none). */
export const changedSinceSnapshot = (s: Pick<Session, "plan" | "snapshotSource">): boolean =>
  s.plan !== null &&
  s.snapshotSource !== null &&
  s.snapshotSource.id === s.plan.lastSnapshotId &&
  !sameContent(s.plan, s.snapshotSource.plan);

/** The Plan on screen differs from the one last saved. */
export const isDirty = (s: Pick<Session, "plan" | "savedPlan">): boolean =>
  s.plan !== null && s.plan !== s.savedPlan;

/** The session of the running app. */
export const sessionStore = createSessionStore();

export const useSession = <T>(selector: (state: Session) => T): T => useStore(sessionStore, selector);
