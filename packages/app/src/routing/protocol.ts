import type { PreviousRoutes, RoutingInput, RoutingResult } from "@wirepath/engine";

type P3 = { readonly x: number; readonly y: number; readonly z: number };

/**
 * What the app and the routing Worker say to each other: plain, structured-clone data only (no
 * SharedArrayBuffer). A full route sends only `input`; an incremental one (#188) adds the previous
 * Routes and the affected cable ids, as `route(input, previous, affected)` takes them.
 */
export interface RoutingJob {
  readonly input: RoutingInput;
  readonly previous?: PreviousRoutes;
  readonly affected?: readonly string[];
}

export interface WorkerRequest {
  readonly generation: number;
  readonly job: RoutingJob;
}

export interface WorkerReply {
  readonly generation: number;
  readonly result: RoutingResult;
}

/** The part of a `Worker` the client uses, so tests can hand it a fake. */
export interface RoutingWorker {
  postMessage(request: WorkerRequest): void;
  terminate(): void;
  onmessage: ((e: MessageEvent<WorkerReply>) => void) | null;
  onerror: ((e: ErrorEvent) => void) | null;
}

/**
 * Drag and pin (#190): "each dragged cable's route without this Waypoint", asked when a ◆ drag
 * starts, for "Release to remove the Waypoint". `input` and `previous` are of the Plan with the
 * Waypoint removed; `cableIds` are the cables locked there (routed incrementally). It goes to a
 * Worker of its own with its own `id`s, so it never meets the main runs' generations or their
 * supersede-by-terminate.
 */
export interface UnlockedJob {
  readonly input: RoutingInput;
  readonly previous: PreviousRoutes;
  readonly cableIds: readonly string[];
}

export interface UnlockedRequest {
  readonly kind: "unlocked";
  readonly id: number;
  readonly job: UnlockedJob;
}

export interface UnlockedReply {
  readonly kind: "unlocked";
  readonly id: number;
  /** Per cable of the job, in its order: the path it would take (empty when it has no route). */
  readonly paths: P3[][];
}

/** The part of a `Worker` the unlocked-routes client uses. */
export interface UnlockedWorker {
  postMessage(request: UnlockedRequest): void;
  terminate(): void;
  onmessage: ((e: MessageEvent<UnlockedReply>) => void) | null;
  onerror: ((e: ErrorEvent) => void) | null;
}
