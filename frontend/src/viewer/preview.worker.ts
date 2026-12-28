import { indexPlan } from "./replay";

self.onmessage = (event: MessageEvent<ArrayBuffer>) => {
  try {
    const start = performance.now();
    const replay = indexPlan(
      JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(event.data)),
    );
    const transfer = Object.values(replay).flatMap((a) =>
      ArrayBuffer.isView(a) ? [a.buffer] : [],
    );
    self.postMessage(
      { replay, snapshot: event.data, indexMs: performance.now() - start },
      { transfer: [...transfer, event.data] },
    );
  } catch {
    self.postMessage({
      error: "Invalid preview. Check plan commands, revision, palette and END.",
    });
  }
};
