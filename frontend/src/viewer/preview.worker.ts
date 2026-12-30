import { emptyReplay, indexPlan } from "./replay";

self.onmessage = (event: MessageEvent<ArrayBuffer>) => {
  try {
    const start = performance.now();
    const input = JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(event.data),
    );
    const replay = "plan" in input ? indexPlan(input) : emptyReplay(input);
    const snapshot = replay.n ? event.data : new ArrayBuffer(0);
    const transfer = Object.values(replay).flatMap((a) =>
      ArrayBuffer.isView(a) ? [a.buffer] : [],
    );
    self.postMessage(
      { replay, snapshot, indexMs: performance.now() - start },
      { transfer: [...transfer, snapshot] },
    );
  } catch {
    self.postMessage({
      error: "Invalid preview. Check plan commands, revision, palette and END.",
    });
  }
};
