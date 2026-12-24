import { getClient } from "../../app/worker/sharedClient";
import { WorkerError } from "../../app/worker/sidecarClient";
import { KEY_SUFFIX } from "../anonymization/anonymizationApi";

/** One anonymized document and the key that is meant to undo it. */
export interface Pairing {
  inputPath: string;
  keyPath: string;
}

export interface RestoredDocument extends Pairing {
  status: "restoring" | "success" | "error";
  outputPath?: string;
  restored?: number;
  /** Placeholders of the key no longer in the document: shown, not an error. */
  missing?: string[];
  /** Placeholders the key does not hold, e.g. invented by a model: left as they are. */
  unknown?: string[];
  notes?: string[];
  errorCode?: string;
  message?: string;
}

export interface RestoreChoices {
  outputDirectory: string;
  password: string;
  language: string;
}

function basenameOf(path: string): string {
  return path.split(/[\\/]/).pop() || path;
}

/** The key the app wrote beside a copy: the copy's own name plus `.restore`. */
export function keyFor(inputPath: string): string {
  return inputPath + KEY_SUFFIX;
}

/**
 * Split a selection into documents, each paired with its key.
 *
 * A key selected alongside wins when it carries the document's name, wherever
 * it sits; otherwise the key next to the document is assumed. The worker
 * says so when that one is not there.
 */
export function pairDocuments(paths: string[]): Pairing[] {
  const keys = paths.filter((path) => path.endsWith(KEY_SUFFIX));
  return paths
    .filter((path) => !path.endsWith(KEY_SUFFIX))
    .map((inputPath) => ({
      inputPath,
      keyPath:
        keys.find(
          (key) => basenameOf(key) === basenameOf(inputPath) + KEY_SUFFIX,
        ) ?? keyFor(inputPath),
    }));
}

/** The name the restored copy gets, before any `-2` the worker may add. */
export function restoredName(inputPath: string, language: string): string {
  const basename = basenameOf(inputPath);
  const suffix = language === "en" ? "-restored" : "-restaure";
  const dot = basename.lastIndexOf(".");
  if (dot <= 0) return `${basename}${suffix}`;
  return `${basename.slice(0, dot)}${suffix}${basename.slice(dot)}`;
}

/**
 * Restore each document in turn with the batch's single password.
 *
 * As in anonymization, one document failing is not the batch failing; the
 * worker going away is, and that error is raised instead.
 */
export async function restoreDocuments(
  pairings: Pairing[],
  choices: RestoreChoices,
  onUpdate: (document: RestoredDocument) => void,
): Promise<void> {
  const client = await getClient();
  for (const pairing of pairings) {
    onUpdate({ ...pairing, status: "restoring" });
    const result = await client.request({
      operation: "restore",
      input_path: pairing.inputPath,
      key_path: pairing.keyPath,
      output_directory: choices.outputDirectory,
      password: choices.password,
      language: choices.language,
    });
    if (result.event !== "result") throw new WorkerError("invalid_response");
    if (result.status === "error") {
      onUpdate({
        ...pairing,
        status: "error",
        errorCode: result.error_code,
        message: result.message,
      });
    } else if ("output_path" in result) {
      onUpdate({
        ...pairing,
        status: "success",
        outputPath: result.output_path,
        restored: result.restored ?? 0,
        missing: result.missing ?? [],
        unknown: result.unknown ?? [],
        notes: result.notes ?? [],
      });
    }
  }
}
