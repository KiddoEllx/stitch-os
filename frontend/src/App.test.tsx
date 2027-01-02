import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { invoke, isTauri } from "@tauri-apps/api/core";
import App from "./App";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(),
  isTauri: vi.fn(() => true),
}));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const response = {
  version: "0.1.0",
  system: "Windows 10",
  environment: "test",
  python: "3.11.0",
  sqlite: "3.40.0",
  database_connected: true,
};

it("shows a pending probe and renders the IPC response", async () => {
  vi.mocked(invoke).mockResolvedValueOnce(response);
  render(<App />);
  expect(screen.getByRole("button", { name: "Checking…" })).toBeDisabled();
  expect(
    screen.getByRole("button", { name: "Keyboard Shortcuts" }),
  ).toHaveAttribute("aria-keyshortcuts", "F1");
  expect(await screen.findAllByText("Connected")).toHaveLength(2);
  expect(invoke).toHaveBeenCalledWith("system_status");
  expect(screen.getByText(/Windows 10/)).toBeVisible();
  expect(
    screen.getByText("4.1 · Trace one color into an outline preview"),
  ).toBeVisible();
  expect(screen.getByText("SQLite 3.40.0")).toBeVisible();
});

it("clears unavailable data and retries a failed connection", async () => {
  vi.mocked(invoke)
    .mockRejectedValueOnce("Python stopped")
    .mockResolvedValueOnce(response);
  render(<App />);
  expect(await screen.findByRole("alert")).toHaveTextContent("Python stopped");
  expect(screen.getByText("Unknown")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Retry connection" }));
  expect(await screen.findAllByText("Connected")).toHaveLength(2);
  expect(screen.queryByRole("alert")).toBeNull();
  expect(invoke).toHaveBeenCalledTimes(2);
});

it("distinguishes SQLite failure from backend failure", async () => {
  vi.mocked(invoke).mockResolvedValueOnce({
    ...response,
    database_connected: false,
  });
  render(<App />);
  expect(await screen.findByRole("alert")).toHaveTextContent("SQLite");
  expect(screen.getByText("Connected")).toBeVisible();
  expect(screen.getByText("Disconnected")).toBeVisible();
});

it("explains how to start the desktop app in browser-only mode", async () => {
  vi.mocked(isTauri).mockReturnValueOnce(false);
  render(<App />);
  expect(await screen.findByRole("alert")).toHaveTextContent("npm run dev");
  expect(invoke).not.toHaveBeenCalled();
});
