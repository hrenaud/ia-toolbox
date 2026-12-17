import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { check, type DownloadEvent } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import { version } from "../../../package.json";
import { en } from "../locales/en";
import { UpdateSection } from "./UpdateSection";

vi.mock("@tauri-apps/plugin-updater", () => ({ check: vi.fn() }));
vi.mock("@tauri-apps/plugin-process", () => ({ relaunch: vi.fn() }));

beforeEach(() => vi.clearAllMocks());

function availableUpdate(
  downloadAndInstall: (
    onEvent: (event: DownloadEvent) => void,
  ) => Promise<void>,
) {
  return {
    version: "9.9.9",
    body: "Faster conversion.",
    downloadAndInstall: vi.fn(downloadAndInstall),
  } as unknown as Awaited<ReturnType<typeof check>>;
}

it("shows the installed version and does not check on its own", () => {
  render(<UpdateSection t={en} />);
  expect(screen.getByText(`Installed version: ${version}`)).toBeVisible();
  // The startup check belongs to the app shell, which honours the setting.
  expect(check).not.toHaveBeenCalled();
});

it("shows an update found at startup, ready to install", () => {
  const update = availableUpdate(() => Promise.resolve());
  render(<UpdateSection t={en} found={update} />);
  expect(screen.getByRole("status")).toHaveTextContent(
    "Version 9.9.9 is available.",
  );
  expect(
    screen.getByRole("button", { name: "Download and install" }),
  ).toBeVisible();
  expect(update!.downloadAndInstall).not.toHaveBeenCalled();
});

it("reports when the app is already up to date", async () => {
  vi.mocked(check).mockResolvedValue(null);
  const user = userEvent.setup();
  render(<UpdateSection t={en} />);
  await user.click(screen.getByRole("button", { name: "Check for updates" }));
  expect(await screen.findByRole("status")).toHaveTextContent(
    "You have the latest version.",
  );
});

it("explains a failed check in plain language and lets the user retry", async () => {
  vi.mocked(check).mockRejectedValue(new Error("error sending request"));
  const user = userEvent.setup();
  render(<UpdateSection t={en} />);
  await user.click(screen.getByRole("button", { name: "Check for updates" }));
  const status = await screen.findByRole("status");
  expect(status).toHaveTextContent(
    "Could not check for updates. Check your internet connection and try again. Your documents can still be processed offline.",
  );
  expect(status).not.toHaveTextContent("error sending request");
  expect(
    screen.getByRole("button", { name: "Check for updates" }),
  ).toBeEnabled();
});

it("downloads only on request, shows progress as text, then offers a restart", async () => {
  let report: (event: DownloadEvent) => void = () => {};
  let finish: () => void = () => {};
  const update = availableUpdate(
    (onEvent) =>
      new Promise<void>((resolve) => {
        report = onEvent;
        finish = resolve;
      }),
  );
  vi.mocked(check).mockResolvedValue(update);
  const user = userEvent.setup();
  render(<UpdateSection t={en} />);

  await user.click(screen.getByRole("button", { name: "Check for updates" }));
  expect(await screen.findByRole("status")).toHaveTextContent(
    "Version 9.9.9 is available.",
  );
  expect(screen.getByText("Faster conversion.")).toBeVisible();
  expect(update!.downloadAndInstall).not.toHaveBeenCalled();

  await user.click(
    screen.getByRole("button", { name: "Download and install" }),
  );
  report({ event: "Started", data: { contentLength: 200 } });
  report({ event: "Progress", data: { chunkLength: 50 } });
  expect(await screen.findByRole("status")).toHaveTextContent(
    "Downloading… 25%",
  );

  finish();
  await user.click(await screen.findByRole("button", { name: "Restart now" }));
  expect(relaunch).toHaveBeenCalled();
});
