import { getClient } from "../worker/sharedClient";
import type { WorkerResult } from "../worker/sidecarClient";

/** Why an OCR request failed, as a code the UI translates. */
export class OcrModelsError extends Error {
  constructor(public readonly code: string) {
    super(code);
    this.name = "OcrModelsError";
  }
}

/** Ask the vision server, through the worker, which models it offers. */
export async function listOcrModels(
  serverUrl: string,
  apiKey?: string,
): Promise<string[]> {
  const client = await getClient();
  const result = await client.request({
    operation: "list_ocr_models",
    server_url: serverUrl,
    api_key: apiKey,
  });
  if (result.event === "models") return result.models;
  throw new OcrModelsError(
    result.event === "result" && result.status === "error"
      ? result.error_code
      : "ocr_server_unreachable",
  );
}

/** Whether this computer can run the built-in engine, and whether it is here. */
export interface OcrEngineStatus {
  available: boolean;
  installed: boolean;
  /** What a download would fetch, shown before the user starts it. */
  downloadBytes: number;
}

function engineStatus(result: WorkerResult): OcrEngineStatus {
  if (result.event === "ocr_engine") {
    return {
      available: result.available,
      installed: result.installed,
      downloadBytes: result.download_bytes,
    };
  }
  throw new OcrModelsError(
    result.event === "result" && result.status === "error"
      ? result.error_code
      : "ocr_download_failed",
  );
}

export async function ocrEngineStatus(): Promise<OcrEngineStatus> {
  const client = await getClient();
  return engineStatus(await client.request({ operation: "ocr_engine_status" }));
}

/** Download and verify the engine; cancelled by stopping the worker. */
export async function installOcrEngine(
  onProgress: (percent: number) => void,
): Promise<OcrEngineStatus> {
  const client = await getClient();
  return engineStatus(
    await client.request({ operation: "install_ocr_engine" }, onProgress),
  );
}

export async function removeOcrEngine(): Promise<OcrEngineStatus> {
  const client = await getClient();
  return engineStatus(await client.request({ operation: "remove_ocr_engine" }));
}
