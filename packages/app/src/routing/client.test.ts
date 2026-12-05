import type { RoutingInput, RoutingResult } from "@wirepath/engine";
import { describe, expect, it } from "vitest";
import { createRoutingClient } from "./client.ts";
import type { RoutingWorker, WorkerReply, WorkerRequest } from "./protocol.ts";

/** A worker the test answers by hand; it records what it was sent and whether it was stopped. */
function fakeWorkers() {
  const spawned: FakeWorker[] = [];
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
    /** Answer the n-th request with a result naming `tag`. */
    reply(n: number, tag: string) {
      const generation = this.sent[n]!.generation;
      this.onmessage?.({ data: { generation, result: resultTagged(tag) } } as MessageEvent<WorkerReply>);
    }
  }
  return {
    spawned,
    spawn: () => {
      const w = new FakeWorker();
      spawned.push(w);
      return w;
    },
  };
}

const input = (tag: string) => ({ tag }) as unknown as RoutingInput;
const resultTagged = (tag: string) => ({ tag }) as unknown as RoutingResult;

describe("the routing Worker client", () => {
  it("sends the plain routing input with a generation number and resolves with the result", async () => {
    const { spawn, spawned } = fakeWorkers();
    const client = createRoutingClient(spawn);
    const run = client.run({ input: input("a") });
    expect(spawned).toHaveLength(1);
    expect(spawned[0]!.sent[0]).toMatchObject({ job: { input: { tag: "a" } } });
    spawned[0]!.reply(0, "a");
    await expect(run).resolves.toEqual({ tag: "a" });
    expect(client.busy).toBe(false);
  });

  it("stops a superseded run with terminate, respawns, and drops its result", async () => {
    const { spawn, spawned } = fakeWorkers();
    const client = createRoutingClient(spawn);
    const first = client.run({ input: input("a") });
    const second = client.run({ input: input("b") });
    expect(spawned[0]!.terminated).toBe(true);
    expect(spawned).toHaveLength(2);
    await expect(first).resolves.toBeNull();
    // A late answer from the stopped worker is dropped.
    spawned[0]!.reply(0, "a");
    spawned[1]!.reply(0, "b");
    await expect(second).resolves.toEqual({ tag: "b" });
    expect(spawned[1]!.sent[0]!.generation).toBeGreaterThan(spawned[0]!.sent[0]!.generation);
  });

  it("drops a reply whose generation is not the current run's", async () => {
    const { spawn, spawned } = fakeWorkers();
    const client = createRoutingClient(spawn);
    const run = client.run({ input: input("a") });
    const worker = spawned[0]!;
    worker.onmessage?.({
      data: { generation: worker.sent[0]!.generation - 1, result: resultTagged("stale") },
    } as MessageEvent<WorkerReply>);
    expect(client.busy).toBe(true);
    worker.reply(0, "a");
    await expect(run).resolves.toEqual({ tag: "a" });
  });

  it("reuses an idle worker, and cancel stops the run under way", async () => {
    const { spawn, spawned } = fakeWorkers();
    const client = createRoutingClient(spawn);
    const first = client.run({ input: input("a") });
    spawned[0]!.reply(0, "a");
    await first;
    const second = client.run({ input: input("b") });
    expect(spawned).toHaveLength(1);
    client.cancel();
    expect(spawned[0]!.terminated).toBe(true);
    await expect(second).resolves.toBeNull();
    expect(client.busy).toBe(false);
  });

  it("resolves null when the worker fails, and runs again on a fresh worker", async () => {
    const { spawn, spawned } = fakeWorkers();
    const client = createRoutingClient(spawn);
    const run = client.run({ input: input("a") });
    spawned[0]!.onerror?.({ message: "boom" } as ErrorEvent);
    await expect(run).resolves.toBeNull();
    const again = client.run({ input: input("b") });
    expect(spawned).toHaveLength(2);
    spawned[1]!.reply(0, "b");
    await expect(again).resolves.toEqual({ tag: "b" });
  });
});
