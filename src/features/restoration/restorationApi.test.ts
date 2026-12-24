import { beforeEach, expect, it, vi } from "vitest";

import { WorkerError } from "../../app/worker/sidecarClient";
import {
  keyFor,
  pairDocuments,
  restoreDocuments,
  restoredName,
  type RestoredDocument,
} from "./restorationApi";

const request = vi.fn();

vi.mock("../../app/worker/sharedClient", () => ({
  getClient: () => Promise.resolve({ request }),
  stopClient: vi.fn(),
}));

beforeEach(() => {
  request.mockReset();
});

function collect() {
  const updates: RestoredDocument[] = [];
  return { updates, onUpdate: (item: RestoredDocument) => updates.push(item) };
}

it("pairs a document with the key named after it", () => {
  expect(keyFor("/dir/a-anonymise.docx")).toBe("/dir/a-anonymise.docx.restore");
});

it("pairs documents with the keys selected alongside them", () => {
  expect(
    pairDocuments([
      "/d/a.docx",
      "/keys/a.docx.restore",
      "/d/b.txt",
      "/d/notes.restore",
    ]),
  ).toEqual([
    { inputPath: "/d/a.docx", keyPath: "/keys/a.docx.restore" },
    // No selected key carries its name: the one beside it is assumed.
    { inputPath: "/d/b.txt", keyPath: "/d/b.txt.restore" },
  ]);
});

it("names the restored copy after the language", () => {
  expect(restoredName("/d/a-anonymise.docx", "fr")).toBe(
    "a-anonymise-restaure.docx",
  );
  expect(restoredName("/d/a-anonymized.docx", "en")).toBe(
    "a-anonymized-restored.docx",
  );
});

it("restores each document on its own, with one password", async () => {
  request
    .mockResolvedValueOnce({
      id: "x",
      event: "result",
      status: "success",
      output_path: "/out/a-restaure.txt",
      restored: 2,
      missing: ["[LIEU 1]"],
      unknown: ["[PERSONNE 3]"],
      notes: [],
    })
    .mockResolvedValueOnce({
      id: "y",
      event: "result",
      status: "error",
      error_code: "restore_key_locked",
      message: "English detail",
    });
  const { updates, onUpdate } = collect();

  await restoreDocuments(
    [
      { inputPath: "/a.txt", keyPath: "/a.txt.restore" },
      { inputPath: "/b.txt", keyPath: "/b.txt.restore" },
    ],
    { outputDirectory: "/out", password: "pw", language: "fr" },
    onUpdate,
  );

  expect(request).toHaveBeenNthCalledWith(1, {
    operation: "restore",
    input_path: "/a.txt",
    key_path: "/a.txt.restore",
    output_directory: "/out",
    password: "pw",
    language: "fr",
  });
  expect(updates.filter((item) => item.status !== "restoring")).toEqual([
    {
      inputPath: "/a.txt",
      keyPath: "/a.txt.restore",
      status: "success",
      outputPath: "/out/a-restaure.txt",
      restored: 2,
      missing: ["[LIEU 1]"],
      unknown: ["[PERSONNE 3]"],
      notes: [],
    },
    {
      inputPath: "/b.txt",
      keyPath: "/b.txt.restore",
      status: "error",
      errorCode: "restore_key_locked",
      message: "English detail",
    },
  ]);
});

it("stops the batch when the worker itself goes away", async () => {
  request.mockRejectedValue(new WorkerError("worker_stopped"));

  await expect(
    restoreDocuments(
      [{ inputPath: "/a.txt", keyPath: "/a.txt.restore" }],
      { outputDirectory: "/out", password: "pw", language: "fr" },
      () => undefined,
    ),
  ).rejects.toBeInstanceOf(WorkerError);
});
