import type { RoutingInput } from "@wirepath/engine";
import { describe, expect, it } from "vitest";
import type { UnpinnedJob, UnpinnedReply, UnpinnedRequest, UnpinnedWorker } from "./protocol.ts";
import { createUnpinnedClient } from "./unpinned.ts";

/** A worker the test answers by hand. */
class FakeWorker implements UnpinnedWorker {
  sent: UnpinnedRequest[] = [];
  terminated = false;
  onmessage: ((e: MessageEvent<UnpinnedReply>) => void) | null = null;
  onerror: ((e: ErrorEvent) => void) | null = null;
  postMessage(request: UnpinnedRequest) {
    this.sent.push(request);
  }
  terminate() {
    this.terminated = true;
  }
  reply(n: number, x: number) {
    const paths = [[{ x, y: 0, z: 0 }]];
    this.onmessage?.({
      data: { kind: "unpinned", id: this.sent[n]!.id, paths },
    } as MessageEvent<UnpinnedReply>);
  }
}

const job = (tag: string): UnpinnedJob => ({
  input: { tag } as unknown as RoutingInput,
  previous: { routes: [], segments: [] },
  cableIds: ["cable-a"],
});

describe("the unpinned-routes Worker client (drag and pin)", () => {
  it("sends an unpinned ask with its own id and resolves with the paths", async () => {
    const workers: FakeWorker[] = [];
    const ask = createUnpinnedClient(() => {
      const w = new FakeWorker();
      workers.push(w);
      return w;
    });
    const answer = ask(job("a"));
    expect(workers[0]!.sent).toEqual([{ kind: "unpinned", id: 1, job: job("a") }]);
    workers[0]!.reply(0, 7);
    expect(await answer).toEqual([[{ x: 7, y: 0, z: 0 }]]);
  });

  it("resolves an older ask to null once a newer one is made, and ignores its late reply; keeps one worker", async () => {
    const workers: FakeWorker[] = [];
    const ask = createUnpinnedClient(() => {
      const w = new FakeWorker();
      workers.push(w);
      return w;
    });
    const first = ask(job("a"));
    const second = ask(job("b"));
    expect(await first).toBeNull();
    workers[0]!.reply(0, 1);
    workers[0]!.reply(1, 2);
    expect(await second).toEqual([[{ x: 2, y: 0, z: 0 }]]);
    expect(workers).toHaveLength(1);
    expect(workers[0]!.terminated).toBe(false);
  });
});
