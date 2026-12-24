import { beforeEach, expect, it, vi } from "vitest";
import { SidecarClient, WorkerStartupError } from "./sidecarClient";

const mock = vi.hoisted(() => ({
  stdout: undefined as ((line: string) => void) | undefined,
  close: undefined as (() => void) | undefined,
  error: undefined as (() => void) | undefined,
  write: vi.fn<(...args: string[]) => Promise<void>>(),
  kill: vi.fn<() => Promise<void>>(),
  spawn: vi.fn(),
  sidecar: vi.fn(),
}));

vi.mock("@tauri-apps/plugin-shell", () => ({
  Command: { sidecar: mock.sidecar },
}));

beforeEach(() => {
  vi.resetAllMocks();
  mock.write.mockResolvedValue();
  mock.kill.mockResolvedValue();
  mock.spawn.mockResolvedValue({ write: mock.write, kill: mock.kill });
  mock.sidecar.mockReturnValue({
    stdout: {
      on: (_: string, handler: typeof mock.stdout) => {
        mock.stdout = handler;
      },
    },
    on: (event: string, handler: () => void) => {
      if (event === "close") mock.close = handler;
      if (event === "error") mock.error = handler;
    },
    spawn: mock.spawn,
  });
});

function sent(index = 0) {
  return JSON.parse(mock.write.mock.calls[index][0]);
}

function emit(event: object) {
  mock.stdout?.(JSON.stringify(event));
}

it("spawns only the fixed sidecar and correlates interleaved requests", async () => {
  const client = await SidecarClient.start();
  const progress = vi.fn();
  const discovery = client.request({ operation: "list_formats" });
  const conversion = client.request(
    { operation: "convert", input_path: "/a.txt", output_directory: "/out" },
    progress,
  );
  expect(mock.sidecar).toHaveBeenCalledExactlyOnceWith(
    "binaries/document-worker",
  );
  expect(sent().id).not.toBe(sent(1).id);
  expect(mock.write.mock.calls[0][0]).toMatch(/\n$/);
  expect(sent(1)).toEqual({
    id: expect.any(String),
    operation: "convert",
    input_path: "/a.txt",
    output_directory: "/out",
  });
  emit({ id: sent(1).id, event: "progress", percent: 50 });
  emit({
    id: sent(1).id,
    event: "result",
    status: "success",
    output_path: "/out/a.md",
  });
  emit({
    id: sent().id,
    event: "formats",
    items: [
      { extension: ".txt", label: "Text", requires_optional_component: false },
    ],
  });
  expect(progress).toHaveBeenCalledWith(50);
  expect(await conversion).toMatchObject({ status: "success" });
  expect(await discovery).toMatchObject({ event: "formats" });
  await client.stop();
  expect(mock.kill).toHaveBeenCalledOnce();
});

it("returns structured per-file errors without poisoning later requests", async () => {
  const client = await SidecarClient.start();
  const result = client.request({
    operation: "convert",
    input_path: "/missing.txt",
    output_directory: "/out",
  });
  emit({
    id: sent().id,
    event: "result",
    status: "error",
    error_code: "input_not_found",
    message: "Select an existing file.",
  });
  expect(await result).toMatchObject({ error_code: "input_not_found" });
  const next = client.request({ operation: "list_formats" });
  emit({ id: sent(1).id, event: "formats", items: [] });
  expect(await next).toMatchObject({ items: [] });
});

it.each(["not JSON private", "{}", "null", "[]"])(
  "rejects malformed output safely: %s",
  async (line) => {
    const client = await SidecarClient.start();
    const result = client.request({ operation: "list_formats" });
    const check = expect(result).rejects.toMatchObject({
      code: "invalid_response",
    });
    mock.stdout?.(line);
    await check;
    expect(mock.kill).toHaveBeenCalledOnce();
    await expect(
      client.request({ operation: "list_formats" }),
    ).rejects.toMatchObject({ code: "invalid_response" });
  },
);

it.each([
  { event: "progress", percent: 101 },
  { event: "progress", percent: "50" },
  { event: "result", status: "success" },
  { event: "result", status: "error", message: "private" },
  { event: "formats", items: [{ extension: 42 }] },
  { event: "result", status: "success", output_path: "/out.md" },
])("validates response fields and operation: %j", async (event) => {
  const client = await SidecarClient.start();
  const result = client.request({ operation: "list_formats" });
  const check = expect(result).rejects.toMatchObject({
    code: "invalid_response",
  });
  emit({ id: sent().id, ...event });
  await check;
});

it.each(["close", "error", "stop"])(
  "rejects pending requests on %s",
  async (event) => {
    const client = await SidecarClient.start();
    const pending = client.request({ operation: "list_formats" });
    const check = expect(pending).rejects.toMatchObject({
      code: "worker_stopped",
    });
    if (event === "stop") await client.stop();
    else if (event === "close") mock.close?.();
    else mock.error?.();
    await check;
  },
);

it("sanitizes spawn and write failures", async () => {
  mock.spawn.mockRejectedValueOnce(new Error("private spawn detail"));
  await expect(SidecarClient.start()).rejects.toMatchObject({
    code: "worker_unavailable",
  });
  const client = await SidecarClient.start();
  mock.write.mockRejectedValueOnce(new Error("private path"));
  await expect(
    client.request({ operation: "list_formats" }),
  ).rejects.toMatchObject({ code: "worker_stopped" });
});

it("handles an exit before spawn resolves", async () => {
  mock.spawn.mockImplementationOnce(async () => {
    mock.close?.();
    return { write: mock.write, kill: mock.kill };
  });
  await expect(SidecarClient.start()).rejects.toMatchObject({
    code: "worker_stopped",
  });
});

it("waits for process termination when stopped", async () => {
  let finish!: () => void;
  mock.kill.mockReturnValueOnce(
    new Promise<void>((resolve) => {
      finish = resolve;
    }),
  );
  const client = await SidecarClient.start();
  let stopped = false;
  const stopping = client.stop().then(() => {
    stopped = true;
  });
  await Promise.resolve();
  expect(stopped).toBe(false);
  finish();
  await stopping;
  expect(stopped).toBe(true);
});

it("rejects an uncorrelated event rather than leaving requests pending", async () => {
  const client = await SidecarClient.start();
  const pending = client.request({ operation: "list_formats" });
  const check = expect(pending).rejects.toMatchObject({
    code: "invalid_response",
  });
  emit({ id: crypto.randomUUID(), event: "formats", items: [] });
  await check;
});

it("surfaces a safe stop failure and permits retry", async () => {
  const client = await SidecarClient.start();
  mock.kill.mockRejectedValueOnce(new Error("sensitive process details"));
  await expect(client.stop()).rejects.toMatchObject({
    code: "worker_stop_failed",
    message: "worker_stop_failed",
  });
  await expect(client.stop()).resolves.toBeUndefined();
  expect(mock.kill).toHaveBeenCalledTimes(2);
  await client.stop();
  expect(mock.kill).toHaveBeenCalledTimes(2);
});

it("can stop again after automatic cleanup fails", async () => {
  const client = await SidecarClient.start();
  mock.kill.mockRejectedValueOnce(new Error("sensitive process details"));
  const pending = client.request({ operation: "list_formats" });
  const failed = expect(pending).rejects.toMatchObject({
    code: "invalid_response",
  });
  mock.stdout?.("invalid JSON");
  await failed;
  await expect(client.stop()).resolves.toBeUndefined();
  expect(mock.kill).toHaveBeenCalledTimes(2);
});

// Anonymization is two operations over the same pipe, and the one that writes
// carries a payload. What matters here is that the payload reaches the worker
// unaltered and that a reply shaped for one operation cannot satisfy another.

const KEPT = [
  { unit_id: "content", start: 13, end: 27, entity_type: "PERSON" },
];

it("sends the kept detections and the choices verbatim", async () => {
  const client = await SidecarClient.start();
  const run = client.request({
    operation: "anonymize",
    input_path: "/dossier.txt",
    output_directory: "/out",
    operator: "mask",
    language: "en",
    detections: KEPT,
  });
  expect(sent()).toEqual({
    id: expect.any(String),
    operation: "anonymize",
    input_path: "/dossier.txt",
    output_directory: "/out",
    operator: "mask",
    language: "en",
    detections: KEPT,
  });
  emit({
    id: sent().id,
    event: "result",
    status: "success",
    output_path: "/out/dossier-anonymized.txt",
    notes: ["xml_attributes_not_analyzed"],
  });
  expect(await run).toMatchObject({
    output_path: "/out/dossier-anonymized.txt",
    notes: ["xml_attributes_not_analyzed"],
  });
});

it("carries an analysis back whole", async () => {
  const client = await SidecarClient.start();
  const run = client.request({ operation: "analyze", input_path: "/a.txt" });
  expect(sent()).toEqual({
    id: expect.any(String),
    operation: "analyze",
    input_path: "/a.txt",
  });
  emit({
    id: sent().id,
    event: "result",
    status: "success",
    language: "fr",
    units: [{ id: "content", location: "document", rewritable: true }],
    detections: [
      {
        unit_id: "content",
        start: 13,
        end: 27,
        entity_type: "PERSON",
        score: 0.85,
        text: "Marie Lefebvre",
        likely: true,
        excerpt: "…signé par Marie Lefebvre le 3…",
        column: false,
      },
    ],
    notes: [],
  });
  const result = await run;
  if (result.event !== "result" || result.status !== "success")
    throw new Error("Expected an analysis");
  if (!("detections" in result)) throw new Error("Expected detections");
  expect(result.detections[0].text).toBe("Marie Lefebvre");
  expect(result.units[0].location).toBe("document");
});

it("lists the anonymization formats, which declare no optional component", async () => {
  const client = await SidecarClient.start();
  const run = client.request({ operation: "list_anonymization_formats" });
  emit({
    id: sent().id,
    event: "formats",
    items: [{ extension: ".docx", label: "Word document" }],
  });
  expect(await run).toMatchObject({
    items: [{ extension: ".docx", label: "Word document" }],
  });
});

// A reply whose shape belongs to another operation is the case that would
// otherwise hand a page a result it never asked for.
it.each([
  { operation: "analyze" as const, reply: { output_path: "/out/a.txt" } },
  {
    operation: "anonymize" as const,
    reply: { units: [], detections: [], notes: [] },
  },
])(
  "refuses a reply shaped for another operation: %j",
  async ({ operation, reply }) => {
    const client = await SidecarClient.start();
    const run = client.request({
      operation,
      input_path: "/a.txt",
      output_directory: "/out",
      operator: "replace",
      language: "fr",
      detections: [],
    });
    const check = expect(run).rejects.toMatchObject({
      code: "invalid_response",
    });
    emit({ id: sent().id, event: "result", status: "success", ...reply });
    await check;
  },
);

it.each([
  {
    language: "fr",
    units: [{ id: "content", location: "document" }],
    detections: [],
    notes: [],
  },
  {
    language: "fr",
    units: [],
    detections: [{ unit_id: "content", start: 0, end: 1 }],
    notes: [],
  },
  { language: "fr", units: [], detections: [], notes: ["note", 42] },
  // The language the names were read in is not optional: the screen shows it
  // so the user can correct it, and a blank there is a question they cannot
  // answer.
  { units: [], detections: [], notes: [] },
  { output_path: "/out/a.txt", notes: "xml_attributes_not_analyzed" },
])("validates an anonymization payload: %j", async (reply) => {
  const client = await SidecarClient.start();
  const run = client.request({ operation: "analyze", input_path: "/a.txt" });
  const check = expect(run).rejects.toMatchObject({
    code: "invalid_response",
  });
  emit({ id: sent().id, event: "result", status: "success", ...reply });
  await check;
});

it("reports progress for an analysis", async () => {
  const client = await SidecarClient.start();
  const progress = vi.fn();
  const run = client.request(
    { operation: "analyze", input_path: "/a.txt" },
    progress,
  );
  emit({ id: sent().id, event: "progress", percent: 0 });
  emit({
    id: sent().id,
    event: "result",
    status: "success",
    language: "fr",
    units: [],
    detections: [],
    notes: [],
  });
  await run;
  expect(progress).toHaveBeenCalledWith(0);
});

it("reports startup cleanup failure without exposing process details", async () => {
  mock.spawn.mockImplementationOnce(async () => {
    mock.close?.();
    return { write: mock.write, kill: mock.kill };
  });
  mock.kill.mockRejectedValueOnce(new Error("sensitive process details"));
  const error = await SidecarClient.start().catch((error: unknown) => error);
  expect(error).toBeInstanceOf(WorkerStartupError);
  expect(error).toMatchObject({
    code: "worker_stop_failed",
    message: "worker_stop_failed",
  });
  if (!(error instanceof WorkerStartupError))
    throw new Error("Missing cleanup handle");
  expect(JSON.stringify(error)).not.toContain("sensitive");
  await expect(error.cleanup()).resolves.toBeUndefined();
  expect(mock.kill).toHaveBeenCalledTimes(2);
});

it("sends the restore password only when there is one", async () => {
  const client = await SidecarClient.start();
  void client.request({
    operation: "anonymize",
    input_path: "/a.txt",
    output_directory: "/out",
    operator: "replace",
    language: "fr",
    detections: [],
    password: "pw",
  });
  void client.request({
    operation: "anonymize",
    input_path: "/a.txt",
    output_directory: "/out",
    operator: "replace",
    language: "fr",
    detections: [],
  });
  expect(sent().password).toBe("pw");
  expect(sent(1)).not.toHaveProperty("password");
});

it("restores a document with its key and reports what came back", async () => {
  const client = await SidecarClient.start();
  const run = client.request({
    operation: "restore",
    input_path: "/a-anonymise.txt",
    key_path: "/a-anonymise.txt.restore",
    output_directory: "/out",
    password: "pw",
    language: "fr",
  });
  expect(sent()).toEqual({
    id: expect.any(String),
    operation: "restore",
    input_path: "/a-anonymise.txt",
    key_path: "/a-anonymise.txt.restore",
    output_directory: "/out",
    password: "pw",
    language: "fr",
  });
  emit({
    id: sent().id,
    event: "result",
    status: "success",
    output_path: "/out/a-anonymise-restaure.txt",
    restored: 2,
    missing: ["[LIEU 1]"],
    unknown: ["[PERSONNE 3]"],
    notes: [],
  });
  expect(await run).toMatchObject({
    restored: 2,
    missing: ["[LIEU 1]"],
    unknown: ["[PERSONNE 3]"],
  });
});

it.each([
  { output_path: "/out/a.txt", restored: "2", missing: [], notes: [] },
  { output_path: "/out/a.txt", restored: 2, missing: [3], notes: [] },
  { output_path: "/out/a.txt", restored: 2, unknown: [3], notes: [] },
  { output_path: "/out/a.txt", key_path: 4, notes: [] },
])("validates a restoration payload: %j", async (reply) => {
  const client = await SidecarClient.start();
  const run = client.request({
    operation: "restore",
    input_path: "/a.txt",
    key_path: "/a.txt.restore",
    output_directory: "/out",
    password: "pw",
    language: "fr",
  });
  const check = expect(run).rejects.toMatchObject({
    code: "invalid_response",
  });
  emit({ id: sent().id, event: "result", status: "success", ...reply });
  await check;
});

it("sends the OCR settings with a conversion and lists a server's models", async () => {
  const client = await SidecarClient.start();
  const ocr = {
    server_url: "http://localhost:11434/v1",
    model: "llava",
    api_key: "secret-key",
  };
  const conversion = client.request({
    operation: "convert",
    input_path: "/scan.png",
    output_directory: "/out",
    ocr,
  });
  const models = client.request({
    operation: "list_ocr_models",
    server_url: ocr.server_url,
    api_key: ocr.api_key,
  });

  expect(sent().ocr).toEqual(ocr);
  expect(sent(1)).toEqual({
    id: expect.any(String),
    operation: "list_ocr_models",
    server_url: ocr.server_url,
    api_key: ocr.api_key,
  });
  emit({
    id: sent().id,
    event: "result",
    status: "success",
    output_path: "/out/scan.md",
    notes: ["ocr_incomplete"],
  });
  emit({ id: sent(1).id, event: "models", models: ["llava"] });

  expect(await conversion).toMatchObject({ notes: ["ocr_incomplete"] });
  expect(await models).toEqual({
    id: sent(1).id,
    event: "models",
    models: ["llava"],
  });
});

it("rejects a model list answering another operation", async () => {
  const client = await SidecarClient.start();
  const formats = client.request({ operation: "list_formats" });

  emit({ id: sent().id, event: "models", models: [] });

  await expect(formats).rejects.toMatchObject({ code: "invalid_response" });
});

it("sends the built-in engine as OCR for a conversion", async () => {
  const client = await SidecarClient.start();
  void client.request({
    operation: "convert",
    input_path: "/scan.png",
    output_directory: "/out",
    ocr: { embedded: true },
  });

  expect(sent().ocr).toEqual({ embedded: true });
});

it("downloads the built-in engine with progress and reports its state", async () => {
  const client = await SidecarClient.start();
  const progress = vi.fn();
  const install = client.request({ operation: "install_ocr_engine" }, progress);
  const engine = {
    event: "ocr_engine",
    available: true,
    installed: true,
    download_bytes: 1500,
  };

  expect(sent()).toEqual({
    id: expect.any(String),
    operation: "install_ocr_engine",
  });
  emit({ id: sent().id, event: "progress", percent: 40 });
  emit({ id: sent().id, ...engine });

  expect(progress).toHaveBeenCalledWith(40);
  expect(await install).toEqual({ id: sent().id, ...engine });
});

it.each([
  { event: "ocr_engine", available: "yes", installed: true, download_bytes: 1 },
  { event: "ocr_engine", available: true, installed: true, download_bytes: -1 },
])("rejects a malformed engine state", async (engine) => {
  const client = await SidecarClient.start();
  const status = client.request({ operation: "ocr_engine_status" });

  emit({ id: sent().id, ...engine });

  await expect(status).rejects.toMatchObject({ code: "invalid_response" });
});

it("rejects an engine state answering another operation", async () => {
  const client = await SidecarClient.start();
  const formats = client.request({ operation: "list_formats" });

  emit({
    id: sent().id,
    event: "ocr_engine",
    available: true,
    installed: false,
    download_bytes: 1,
  });

  await expect(formats).rejects.toMatchObject({ code: "invalid_response" });
});
