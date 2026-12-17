import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { AppShell } from "./AppShell";
import * as conversionApi from "../features/conversion/conversionApi";
import * as anonymizationApi from "../features/anonymization/anonymizationApi";
import { stopClient } from "./worker/sharedClient";
import { check } from "@tauri-apps/plugin-updater";

// Mock the conversion API
vi.mock("../features/conversion/conversionApi");
vi.mock("../features/anonymization/anonymizationApi");
vi.mock("./worker/sharedClient");

vi.mock("@tauri-apps/plugin-updater", () => ({ check: vi.fn() }));
vi.mock("@tauri-apps/plugin-process", () => ({ relaunch: vi.fn() }));

// Mock Tauri dialog and webview
vi.mock("@tauri-apps/plugin-dialog", () => ({
  open: vi.fn(),
}));

vi.mock("@tauri-apps/api/webview", () => ({
  getCurrentWebview: () => ({
    onDragDropEvent: vi.fn(() => Promise.resolve(() => {})),
  }),
}));

let media: EventTarget & { matches: boolean };
beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(navigator, "language", "get").mockReturnValue("en-US");
  media = Object.assign(new EventTarget(), { matches: false });
  vi.stubGlobal("matchMedia", () => media);

  // Mock the API
  vi.mocked(check).mockResolvedValue(null);
  vi.mocked(conversionApi.loadSupportedFormats).mockResolvedValue([
    {
      extension: ".pdf",
      label: "PDF",
      requiresOptionalComponent: false,
    },
  ]);
  vi.mocked(anonymizationApi.loadAnonymizationFormats).mockResolvedValue([
    { extension: ".docx", label: "Word document" },
  ]);
});

it("renders named navigation and selected workflow content", async () => {
  const user = userEvent.setup();
  render(<AppShell />);
  expect(
    screen.getByRole("heading", { level: 1, name: "Convert to Markdown" }),
  ).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Anonymize documents" }));
  expect(
    screen.getByRole("heading", { level: 1, name: "Anonymize documents" }),
  ).toBeVisible();
  // The workflow shows its own page, not a placeholder.
  expect(
    await screen.findByRole("button", { name: "Select files" }),
  ).toBeVisible();
});

it("offers restoring as its own workflow", async () => {
  const user = userEvent.setup();
  render(<AppShell />);
  await user.click(
    screen.getByRole("button", { name: "Restore anonymized documents" }),
  );
  expect(
    screen.getByRole("heading", {
      level: 1,
      name: "Restore anonymized documents",
    }),
  ).toBeVisible();
  expect(
    await screen.findByRole("button", { name: "Select documents and keys" }),
  ).toBeVisible();
});

it("keeps the shared worker alive across workflows and stops it on shutdown", async () => {
  const user = userEvent.setup();
  const view = render(<AppShell />);
  await user.click(screen.getByRole("button", { name: "Anonymize documents" }));
  await user.click(screen.getByRole("button", { name: "Convert to Markdown" }));
  // One worker serves both workflows. A page that stopped it on its way out
  // would kill the process the next page is about to ask for.
  expect(stopClient).not.toHaveBeenCalled();
  view.unmount();
  expect(stopClient).toHaveBeenCalled();
});

it("opens a labelled settings dialog, closes on Escape and returns focus", async () => {
  const user = userEvent.setup();
  render(<AppShell />);
  const trigger = screen.getByRole("button", { name: "Settings" });
  await user.click(trigger);
  const dialog = screen.getByRole("dialog", { name: "Settings" });
  expect(screen.getByLabelText("Language")).toHaveFocus();
  fireEvent.keyDown(dialog, { key: "Escape" });
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(trigger).toHaveFocus();
});

it("changes language and appearance, preserving explicit choices on remount", async () => {
  const user = userEvent.setup();
  const view = render(<AppShell />);
  await user.click(screen.getByRole("button", { name: "Settings" }));
  await user.selectOptions(screen.getByLabelText("Language"), "fr");
  expect(document.documentElement.lang).toBe("fr");
  await user.selectOptions(screen.getByLabelText("Apparence"), "dark");
  expect(document.documentElement.dataset.theme).toBe("dark");
  view.unmount();
  render(<AppShell />);
  expect(screen.getByRole("button", { name: "Paramètres" })).toBeVisible();
  expect(document.documentElement.dataset.theme).toBe("dark");
});

it("follows system language and theme changes without persisting them", () => {
  render(<AppShell />);
  vi.spyOn(navigator, "language", "get").mockReturnValue("fr-FR");
  act(() => window.dispatchEvent(new Event("languagechange")));
  expect(document.documentElement.lang).toBe("fr");
  act(() => {
    media.matches = true;
    media.dispatchEvent(new Event("change"));
  });
  expect(document.documentElement.dataset.theme).toBe("dark");
  expect(localStorage.length).toBe(0);
});

it("opens the user guide from its own navigation entry", async () => {
  const user = userEvent.setup();
  render(<AppShell />);
  const help = screen.getByRole("navigation", { name: "Help" });
  await user.click(within(help).getByRole("button", { name: "User guide" }));
  expect(
    screen.getByRole("heading", { level: 1, name: "User guide" }),
  ).toBeVisible();
  expect(
    screen.getByRole("link", { name: "Why convert to Markdown" }),
  ).toBeVisible();
});

it("checks for an update at startup and points to it without downloading", async () => {
  const downloadAndInstall = vi.fn();
  vi.mocked(check).mockResolvedValue({
    version: "9.9.9",
    downloadAndInstall,
  } as unknown as Awaited<ReturnType<typeof check>>);
  const user = userEvent.setup();
  render(<AppShell />);
  const notice = await screen.findByText("Version 9.9.9 is available.", {
    selector: ".update-notice *",
  });
  expect(notice).toBeVisible();
  await user.click(screen.getByRole("button", { name: "See the update" }));
  const dialog = screen.getByRole("dialog", { name: "Settings" });
  expect(
    within(dialog).getByRole("button", { name: "Download and install" }),
  ).toBeVisible();
  expect(downloadAndInstall).not.toHaveBeenCalled();
});

it("stays silent at startup when the update check fails offline", async () => {
  vi.mocked(check).mockRejectedValue(new Error("error sending request"));
  render(<AppShell />);
  await vi.waitFor(() => expect(check).toHaveBeenCalledTimes(1));
  expect(screen.queryByText(/Could not check for updates/)).toBeNull();
  expect(screen.queryByRole("button", { name: "See the update" })).toBeNull();
});

it("lets the user turn off the startup check", async () => {
  const user = userEvent.setup();
  const view = render(<AppShell />);
  await user.click(screen.getByRole("button", { name: "Settings" }));
  const box = screen.getByRole("checkbox", {
    name: "Check for updates when the app starts",
  });
  expect(box).toBeChecked();
  await user.click(box);
  view.unmount();
  vi.mocked(check).mockClear();
  render(<AppShell />);
  expect(check).not.toHaveBeenCalled();
});
