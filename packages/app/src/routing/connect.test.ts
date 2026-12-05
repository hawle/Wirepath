import {
  applyEdit,
  buildRoutingInput,
  createMemoryFolder,
  createProjectFromSample,
  route,
  type Project,
} from "@wirepath/engine";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createSessionStore, isDirty } from "../session/store.ts";
import { createRoutingClient } from "./client.ts";
import { connectRouting } from "./connect.ts";
import type { RoutingWorker, WorkerReply, WorkerRequest } from "./protocol.ts";
import { createRoutingStore } from "./routingStore.ts";

/** Workers the test answers by hand, with the real router. */
class FakeWorker implements RoutingWorker {
  sent: WorkerRequest[] = [];
  terminated = false;
  onmessage: ((e: MessageEvent<WorkerReply>) => void) | null = null;
  onerror: ((e: ErrorEvent) => void) | null = null;
  postMessage(request: WorkerRequest) {
    this.sent.push(request);
  }
  terminate() {
    this.terminated = true;
  }
  /** Route the n-th request (the last by default) and answer it. */
  answer(n = this.sent.length - 1) {
    const { generation, job } = this.sent[n]!;
    const result = route(job.input, job.previous, job.affected);
    this.onmessage?.({ data: { generation, result } } as MessageEvent<WorkerReply>);
  }
}

let sample: Project;
beforeAll(async () => {
  sample = await createProjectFromSample(createMemoryFolder());
});

let workers: FakeWorker[];
let session: ReturnType<typeof createSessionStore>;
let routing: ReturnType<typeof createRoutingStore>;
let disconnect: () => void;
const worker = () => workers[workers.length - 1]!;
const settled = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  workers = [];
  session = createSessionStore();
  routing = createRoutingStore();
  const client = createRoutingClient(() => {
    const w = new FakeWorker();
    workers.push(w);
    return w;
  });
  disconnect = connectRouting(session, client, routing);
  return () => disconnect();
});

const rename = (name: string) => session.getState().applyEdit({ type: "setProjectName", name });

describe("routing in the Worker", () => {
  it("routes the cables with no saved Route when a project opens, without an undo step", async () => {
    session.getState().openProject(sample);
    expect(worker().sent[0]!.job.previous).toEqual({ routes: [], segments: [] });
    worker().answer();
    await settled();
    const plan = session.getState().plan!;
    expect(plan.routes.length).toBeGreaterThan(30);
    expect(session.getState().canUndo).toBe(false);
    // Routes worked out for the Plan as opened are not unsaved work.
    expect(isDirty(session.getState())).toBe(false);
    expect(routing.getState().result?.warnings.map((w) => w.ruleId)).toEqual(["no-route-found"]);
  }, 20_000);

  it("runs a full route after a committed edit and folds the Routes into that edit's undo step", async () => {
    session.getState().openProject(sample);
    worker().answer();
    await settled();
    const opened = session.getState().plan!;
    rename("Routed");
    const job = worker().sent.at(-1)!.job;
    expect(job.previous).toBeUndefined();
    worker().answer();
    await settled();
    const routed = session.getState().plan!;
    expect(routed.name).toBe("Routed");
    expect(routed.routes).toEqual(route(buildRoutingInput(routed)).routes);
    session.getState().undo();
    expect(session.getState().plan).toBe(opened);
    expect(session.getState().canUndo).toBe(false);
    session.getState().redo();
    expect(session.getState().plan!.routes).toEqual(routed.routes);
  }, 20_000);

  it("never routes during a gesture, only once it is released", async () => {
    session.getState().openProject(sample);
    worker().answer();
    await settled();
    const sent = () => workers.reduce((n, w) => n + w.sent.length, 0);
    const before = sent();
    session.getState().beginGesture();
    session.getState().previewPlan({ ...session.getState().plan!, name: "Moving" });
    session.getState().previewPlan({ ...session.getState().plan!, name: "Moved" });
    expect(sent()).toBe(before);
    session.getState().endGesture();
    expect(sent()).toBe(before + 1);
  }, 20_000);

  it("folds a result that arrives during a gesture into the Plan the gesture began from", async () => {
    session.getState().openProject(sample);
    worker().answer();
    await settled();
    rename("Edited");
    session.getState().beginGesture();
    session.getState().previewPlan({ ...session.getState().plan!, name: "Dragging" });
    worker().answer();
    await settled();
    expect(session.getState().plan!.name).toBe("Dragging");
    session.getState().cancelGesture();
    const back = session.getState().plan!;
    expect(back.name).toBe("Edited");
    expect(routing.getState().resultPlan).toBe(back);
  }, 20_000);

  it("drops a superseded run's result: the first worker is stopped and its late answer ignored", async () => {
    session.getState().openProject(sample);
    worker().answer();
    await settled();
    rename("First");
    const first = worker();
    rename("Second");
    expect(first.terminated).toBe(true);
    const second = worker();
    expect(second).not.toBe(first);
    first.answer();
    await settled();
    expect(routing.getState().running).toBe(true);
    second.answer();
    await settled();
    expect(routing.getState().running).toBe(false);
    expect(session.getState().plan!.name).toBe("Second");
    // Two edits, two undo steps: no step was added for either result.
    session.getState().undo();
    session.getState().undo();
    expect(session.getState().canUndo).toBe(false);
  }, 20_000);

  it("cancels the run when the edit is undone before the result arrives", async () => {
    session.getState().openProject(sample);
    worker().answer();
    await settled();
    const opened = session.getState().plan!;
    rename("Undone");
    const running = worker();
    session.getState().undo();
    expect(running.terminated).toBe(true);
    expect(session.getState().plan).toBe(opened);
    expect(routing.getState().running).toBe(false);
    expect(routing.getState().resultPlan).toBe(opened);
    // Redo brings back the edit, whose full route never arrived: it runs again.
    session.getState().redo();
    expect(worker().sent.at(-1)!.job.previous).toBeUndefined();
  }, 20_000);

  it("keeps a project's saved Routes exactly as saved when it opens", async () => {
    const full = route(buildRoutingInput(sample.plan));
    const saved = applyEdit(sample.plan, {
      type: "setRoutes",
      routes: full.routes,
      segments: full.segments,
    });
    session.getState().openProject({ ...sample, plan: saved } as Project);
    worker().answer();
    await settled();
    expect(session.getState().plan).toBe(saved);
    expect(routing.getState().resultPlan).toBe(saved);
  }, 20_000);

  it("ends the run when the Worker fails", async () => {
    session.getState().openProject(sample);
    worker().onerror?.({ message: "boom" } as ErrorEvent);
    await settled();
    expect(routing.getState().running).toBe(false);
  });
});
