import { getClient } from "../worker/sharedClient";

/** Why the models could not be listed, as a code the UI translates. */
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
