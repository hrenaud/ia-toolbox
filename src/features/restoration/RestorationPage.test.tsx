import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fr } from "../../app/locales/fr";
import * as anonymizationApi from "../anonymization/anonymizationApi";
import { RestorationPage } from "./RestorationPage";
import * as api from "./restorationApi";
import * as dialogModule from "@tauri-apps/plugin-dialog";

vi.mock("../anonymization/anonymizationApi");
vi.mock("./restorationApi", async (original) => ({
  ...(await original<typeof api>()),
  restoreDocuments: vi.fn(),
}));
vi.mock("@tauri-apps/plugin-dialog");

/**
 * Restoring puts personal data back, so the page shows which key goes with
 * which document before anything is written, asks for the password once, and
 * reports each document on its own.
 */

async function pickFiles(paths: string[]) {
  vi.mocked(dialogModule.open).mockResolvedValueOnce(paths);
  await userEvent.click(
    screen.getByRole("button", { name: fr["restoration.selectFiles"] }),
  );
}

async function pickOutput(directory = "/out") {
  vi.mocked(dialogModule.open).mockResolvedValueOnce(directory);
  await userEvent.click(
    screen.getByRole("button", { name: fr["restoration.selectOutput"] }),
  );
}

async function typePassword(value = "secret") {
  await userEvent.type(
    screen.getByLabelText(fr["restoration.password"]),
    value,
  );
}

function restoreButton() {
  return screen.getByRole("button", { name: fr["restoration.restore"] });
}

async function renderPage() {
  render(<RestorationPage locale="fr" />);
  await waitFor(() =>
    expect(anonymizationApi.loadAnonymizationFormats).toHaveBeenCalled(),
  );
}

beforeEach(() => {
  vi.mocked(anonymizationApi.loadAnonymizationFormats).mockResolvedValue([
    { extension: ".docx", label: "Document Word" },
  ]);
  vi.mocked(api.restoreDocuments).mockResolvedValue(undefined);
});

describe("pairing documents with their keys", () => {
  it("names the key each document will be restored with", async () => {
    await renderPage();

    await pickFiles(["/d/a-anonymise.docx", "/k/a-anonymise.docx.restore"]);

    expect(
      screen.getByText(
        fr["restoration.keyFor"].replace("{name}", "a-anonymise.docx.restore"),
      ),
    ).toBeVisible();
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
  });

  it("lets the user choose another key for one document", async () => {
    await renderPage();
    await pickFiles(["/d/a-anonymise.docx"]);

    vi.mocked(dialogModule.open).mockResolvedValueOnce("/k/autre.restore");
    await userEvent.click(
      screen.getByRole("button", {
        name: `${fr["restoration.chooseKey"]} a-anonymise.docx`,
      }),
    );

    expect(
      screen.getByText(
        fr["restoration.keyFor"].replace("{name}", "autre.restore"),
      ),
    ).toBeVisible();
  });
});

describe("restoring", () => {
  it("waits for a document, a password and a folder", async () => {
    await renderPage();
    expect(restoreButton()).toBeDisabled();

    await pickFiles(["/d/a-anonymise.docx"]);
    await typePassword();
    expect(restoreButton()).toBeDisabled();

    await pickOutput();
    expect(restoreButton()).toBeEnabled();
  });

  it("sends every pairing with the one password, then forgets it", async () => {
    await renderPage();
    await pickFiles(["/d/a-anonymise.docx", "/d/b-anonymise.docx"]);
    await typePassword();
    await pickOutput();

    await userEvent.click(restoreButton());

    await waitFor(() => expect(api.restoreDocuments).toHaveBeenCalled());
    expect(vi.mocked(api.restoreDocuments).mock.calls[0].slice(0, 2)).toEqual([
      [
        {
          inputPath: "/d/a-anonymise.docx",
          keyPath: "/d/a-anonymise.docx.restore",
        },
        {
          inputPath: "/d/b-anonymise.docx",
          keyPath: "/d/b-anonymise.docx.restore",
        },
      ],
      { outputDirectory: "/out", password: "secret", language: "fr" },
    ]);
    expect(screen.getByLabelText(fr["restoration.password"])).toHaveValue("");
  });

  it("reports each document on its own, in words", async () => {
    vi.mocked(api.restoreDocuments).mockImplementation(
      async (_pairings, _choices, onUpdate) => {
        onUpdate({
          inputPath: "/d/a-anonymise.docx",
          keyPath: "/d/a-anonymise.docx.restore",
          status: "success",
          outputPath: "/out/a-anonymise-restaure.docx",
          restored: 3,
          missing: ["[LIEU 1]"],
          unknown: ["[PERSONNE 3]"],
          notes: [],
        });
        onUpdate({
          inputPath: "/d/b-anonymise.docx",
          keyPath: "/d/b-anonymise.docx.restore",
          status: "error",
          errorCode: "restore_key_locked",
          message: "English detail",
        });
      },
    );
    await renderPage();
    await pickFiles(["/d/a-anonymise.docx", "/d/b-anonymise.docx"]);
    await typePassword();
    await pickOutput();

    await userEvent.click(restoreButton());

    expect(
      await screen.findByText("/out/a-anonymise-restaure.docx"),
    ).toBeVisible();
    expect(
      screen.getByText(fr["restoration.restoredCount"].replace("{count}", "3")),
    ).toBeVisible();
    expect(
      screen.getByText(fr["restoration.missing"].replace("{list}", "[LIEU 1]")),
    ).toBeVisible();
    expect(
      screen.getByText(
        fr["restoration.unknown"].replace("{list}", "[PERSONNE 3]"),
      ),
    ).toBeVisible();
    expect(
      screen.getByText(fr["restoration.failure.restore_key_locked"]),
    ).toBeVisible();
  });

  it("surfaces the worker going away as a blocking error", async () => {
    vi.mocked(api.restoreDocuments).mockRejectedValue(
      new Error("worker_stopped"),
    );
    await renderPage();
    await pickFiles(["/d/a-anonymise.docx"]);
    await typePassword();
    await pickOutput();

    await userEvent.click(restoreButton());

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "worker_stopped",
    );
  });
});
