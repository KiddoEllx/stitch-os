import { create } from "zustand";
import { readStatus, type SystemStatus } from "../services/backend";

type Snapshot =
  | { state: "idle" | "checking" }
  | { state: "available"; status: SystemStatus; checked: Date }
  | { state: "error"; message: string; checked: Date };

interface Runtime {
  snapshot: Snapshot;
  check: () => Promise<void>;
}

export const useRuntime = create<Runtime>((set, get) => ({
  snapshot: { state: "idle" },
  async check() {
    if (get().snapshot.state === "checking") return;
    set({ snapshot: { state: "checking" } });
    try {
      const status = await readStatus();
      set({ snapshot: { state: "available", status, checked: new Date() } });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      set({ snapshot: { state: "error", message, checked: new Date() } });
    }
  },
}));
