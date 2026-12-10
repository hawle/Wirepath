import {
  applyEdit,
  buildRoutingInput,
  createMemoryFolder,
  createProjectFromSample,
  compareIds,
  route,
  type Plan,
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

/** Open the sample and let its first routing run finish; the Plan as routed. */
async function openRouted() {
  session.getState().openProject(sample);
  worker().answer();
  await settled();
  return session.getState().plan!;
}
type WallDevice = Extract<Plan["devices"][number], { offsetMm: number }>;
/** The first socket on a Wall, by id. */
const socketOf = (plan: Plan) =>
  plan.devices
    .filter((d): d is WallDevice => d.type === "socket" && "offsetMm" in d)
    .sort((a, b) => compareIds(a.id, b.id))[0]!;
/** Move that socket 30 cm along its Wall. */
const moveSocket = () => {
  const socket = socketOf(session.getState().plan!);
  session.getState().applyEdit({
    type: "updateDevice",
    deviceId: socket.id,
    changes: { offsetMm: socket.offsetMm + 300 },
  });
};
const socketCable = (plan: Plan) => {
  const id = socketOf(plan).id;
  return plan.cables.find((c) => c.to === id || c.from === id)!.id;
};

describe("routing in the Worker", () => {
  it("routes the cables with no saved Route when a project opens, without an undo step", async () => {
    session.getState().openProject(sample);
    expect(worker().sent[0]!.job.previous).toEqual({ routes: [], routeLegs: [] });
    worker().answer();
    await settled();
    const plan = session.getState().plan!;
    expect(plan.routes.length).toBeGreaterThan(30);
    expect(session.getState().canUndo).toBe(false);
    // Routes worked out for the Plan as opened are not unsaved work.
    expect(isDirty(session.getState())).toBe(false);
    expect(routing.getState().result?.warnings.map((w) => w.ruleId)).toEqual(["no-route-found"]);
  }, 20_000);

  it("re-routes only the cables an edit affected, against the kept Routes", async () => {
    const opened = await openRouted();
    moveSocket();
    const job = worker().sent.at(-1)!.job;
    expect(job.previous).toEqual({ routes: opened.routes, routeLegs: opened.routeLegs });
    // The socket's own cable, and some near it, but far from all.
    expect(job.affected).toContain(socketCable(opened));
    expect(job.affected!.length).toBeLessThan(opened.cables.length / 2);
    worker().answer();
    await settled();
    const routed = session.getState().plan!;
    // Every cable away from the edit keeps its Route exactly.
    const untouched = opened.routes.filter((r) => !job.affected!.includes(r.cableId));
    expect(untouched.length).toBeGreaterThan(20);
    for (const r of untouched) expect(routed.routes).toContainEqual(r);
  }, 20_000);

  it("re-routes nothing for an edit the router does not read", async () => {
    const opened = await openRouted();
    rename("Renamed");
    // Only the sample's detached Garage Feeder, which has no Route to keep (No route found).
    const routeless = opened.cables.filter((c) => !opened.routes.some((r) => r.cableId === c.id));
    expect(routeless.length).toBe(1);
    expect(worker().sent.at(-1)!.job.affected).toEqual([routeless[0]!.id]);
    worker().answer();
    await settled();
    expect(session.getState().plan!.routes).toEqual(opened.routes);
  }, 20_000);

  it("runs a full route when the edit changes the Wall-zone default, and applies it directly", async () => {
    await openRouted();
    session.getState().applyEdit({ type: "setPreferences", preferences: { wallZoneDefault: "vertical" } });
    const job = worker().sent.at(-1)!.job;
    expect(job.previous).toBeUndefined();
    expect(job.affected).toBeUndefined();
    worker().answer();
    await settled();
    const routed = session.getState().plan!;
    expect(routed.routes).toEqual(route(buildRoutingInput(routed)).routes);
  }, 20_000);

  it("runs a full route when a weight changes, and one Undo restores the old settings and routes", async () => {
    const opened = await openRouted();
    const weights = opened.preferences.routingWeights;
    session.getState().applyEdit({
      type: "setPreferences",
      preferences: { routingWeights: { ...weights, room: { ...weights.room, drillPoint: 20_000 } } },
    });
    const job = worker().sent.at(-1)!.job;
    expect(job.previous).toBeUndefined();
    expect(job.affected).toBeUndefined();
    expect(job.input.weights.room.drillPoint).toBe(20_000);
    worker().answer();
    await settled();
    const routed = session.getState().plan!;
    expect(routed.routes).toEqual(route(buildRoutingInput(routed)).routes);
    session.getState().undo();
    expect(session.getState().plan).toBe(opened);
    expect(session.getState().plan!.preferences.routingWeights).toEqual(weights);
    expect(session.getState().canUndo).toBe(false);
  }, 30_000);

  it("folds the result into the edit's undo step: one Undo restores the old plan and the old routes", async () => {
    const opened = await openRouted();
    moveSocket();
    worker().answer();
    await settled();
    const routed = session.getState().plan!;
    expect(routed.routes).not.toEqual(opened.routes);
    session.getState().undo();
    expect(session.getState().plan).toBe(opened);
    expect(session.getState().canUndo).toBe(false);
    session.getState().redo();
    expect(session.getState().plan!.routes).toEqual(routed.routes);
  }, 20_000);

  it("dims the affected cables while the run is under way", async () => {
    const opened = await openRouted();
    moveSocket();
    expect(routing.getState().running).toBe(true);
    expect(routing.getState().affected).toEqual(worker().sent.at(-1)!.job.affected);
    expect(routing.getState().affected).toContain(socketCable(opened));
    worker().answer();
    await settled();
    expect(routing.getState().running).toBe(false);
    expect(routing.getState().affected).toEqual([]);
  }, 20_000);

  it("lets a new edit supersede a running one, and re-routes what both touched", async () => {
    const opened = await openRouted();
    moveSocket();
    const first = worker();
    const firstAffected = first.sent.at(-1)!.job.affected!;
    rename("Second");
    expect(first.terminated).toBe(true);
    // The kept Routes are still the opened ones, so the socket's cables are still affected.
    const job = worker().sent.at(-1)!.job;
    expect(job.previous).toEqual({ routes: opened.routes, routeLegs: opened.routeLegs });
    expect(job.affected).toEqual(firstAffected);
    worker().answer();
    await settled();
    expect(session.getState().plan!.name).toBe("Second");
    expect(routing.getState().running).toBe(false);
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
    moveSocket();
    const running = worker();
    const affected = running.sent.at(-1)!.job.affected;
    session.getState().undo();
    expect(running.terminated).toBe(true);
    expect(session.getState().plan).toBe(opened);
    expect(routing.getState().running).toBe(false);
    expect(routing.getState().resultPlan).toBe(opened);
    // Redo brings back the edit, whose run never arrived: the same incremental run again.
    session.getState().redo();
    const again = worker().sent.at(-1)!.job;
    expect(again.previous).toEqual({ routes: opened.routes, routeLegs: opened.routeLegs });
    expect(again.affected).toEqual(affected);
  }, 20_000);

  it("re-routes incrementally after an edit that removes cables, and Routes with them", async () => {
    const opened = await openRouted();
    const socket = socketOf(opened);
    session.getState().applyEdit({ type: "deleteDevices", deviceIds: [socket.id] });
    const job = worker().sent.at(-1)!.job;
    expect(job.previous).toBeDefined();
    expect(job.affected!.length).toBeLessThan(opened.cables.length / 2);
  }, 20_000);

  it("re-routes incrementally after an edit made before the routes of the opened project arrive", async () => {
    const full = route(buildRoutingInput(sample.plan));
    const saved = applyEdit(sample.plan, {
      type: "setRoutes",
      routes: full.routes,
      routeLegs: full.routeLegs,
    });
    session.getState().openProject({ ...sample, plan: saved } as Project);
    moveSocket();
    const job = worker().sent.at(-1)!.job;
    expect(job.previous).toEqual({ routes: saved.routes, routeLegs: saved.routeLegs });
    expect(job.affected).toContain(socketCable(saved));
  }, 20_000);

  it("keeps a project's saved Routes exactly as saved when it opens", async () => {
    const full = route(buildRoutingInput(sample.plan));
    const saved = applyEdit(sample.plan, {
      type: "setRoutes",
      routes: full.routes,
      routeLegs: full.routeLegs,
    });
    session.getState().openProject({ ...sample, plan: saved } as Project);
    worker().answer();
    await settled();
    expect(session.getState().plan).toBe(saved);
    expect(routing.getState().resultPlan).toBe(saved);
  }, 20_000);

  it("lets a Snapshot taken while routing wait for the result, so it holds the edit's Routes", async () => {
    const opened = await openRouted();
    moveSocket();
    const taken = session.getState().takeSnapshot("moved");
    for (let i = 0; i < 5; i++) await settled();
    worker().answer();
    expect(await taken).toBeNull();
    const project = session.getState().project!;
    const id = session.getState().snapshots.at(-1)!.id;
    const snapshot = await project.snapshotPlan(id);
    expect(session.getState().plan!.routes).not.toEqual(opened.routes);
    expect(snapshot.routes).toEqual(session.getState().plan!.routes);
  }, 20_000);

  it("ends the run when the Worker fails", async () => {
    session.getState().openProject(sample);
    worker().onerror?.({ message: "boom" } as ErrorEvent);
    await settled();
    expect(routing.getState().running).toBe(false);
  });
});
