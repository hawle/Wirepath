import type { PreviousRoutes, RoutingInput, RoutingResult } from "@wirepath/engine";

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
