import { invoke, isTauri } from "@tauri-apps/api/core";

export interface SystemStatus {
  version: string;
  environment: string;
  system: string;
  python: string;
  sqlite: string;
  database_connected: boolean;
}

export function readStatus(): Promise<SystemStatus> {
  if (!isTauri()) {
    throw new Error(
      "Open STITCH OS with npm run dev to connect through the desktop shell.",
    );
  }
  return invoke<SystemStatus>("system_status");
}
