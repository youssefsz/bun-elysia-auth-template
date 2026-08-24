import { describe, expect, test } from "bun:test";
import { PollingLoop } from "../polling-loop";

describe("PollingLoop", () => {
  test("waits for an active poll during shutdown", async () => {
    let markStarted = () => {};
    const started = new Promise<void>((resolve) => { markStarted = resolve; });
    let releasePoll = () => {};
    const release = new Promise<void>((resolve) => { releasePoll = resolve; });
    const loop = new PollingLoop(async () => {
      markStarted();
      await release;
      return 1_000;
    }, () => {});
    loop.start();
    await started;
    let stopped = false;
    const stopping = loop.stop().then(() => { stopped = true; });
    await Promise.resolve();
    expect(stopped).toBe(false);
    releasePoll();
    await stopping;
    expect(stopped).toBe(true);
    expect(loop.isRunning()).toBe(false);
  });
});
