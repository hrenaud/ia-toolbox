import { useEffect, useRef, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { dictionaries, type Locale } from "../../app/i18n";
import type { FormatInfo } from "../../app/worker/sidecarClient";
import {
  KEY_SUFFIX,
  loadAnonymizationFormats,
} from "../anonymization/anonymizationApi";
import {
  pairDocuments,
  restoreDocuments,
  type RestoredDocument,
} from "./restorationApi";
import "../anonymization/AnonymizationPage.css";

interface RestorationPageProps {
  locale: Locale;
}

type Translations = (typeof dictionaries)["en"];

function basenameOf(path: string): string {
  return path.split(/[\\/]/).pop() || path;
}

function describe(
  prefix: "failure" | "note",
  code: string | undefined,
  fallback: string | undefined,
  t: Translations,
): string {
  const key = `restoration.${prefix}.${code}` as keyof Translations;
  return t[key] ?? fallback ?? t["restoration.unknownError"];
}

/**
 * Undo an anonymization: each document is shown with the key it will be read
 * with, the password is asked once for the batch and forgotten after it.
 */
export function RestorationPage({ locale }: RestorationPageProps) {
  const [formats, setFormats] = useState<FormatInfo[]>([]);
  const [paths, setPaths] = useState<string[]>([]);
  /** Keys the user picked by hand, by document path. */
  const [chosenKeys, setChosenKeys] = useState<Record<string, string>>({});
  const [password, setPassword] = useState("");
  const [outputDirectory, setOutputDirectory] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [results, setResults] = useState<RestoredDocument[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState("");
  const errorAlertRef = useRef<HTMLDivElement>(null);
  const shouldFocusError = useRef(false);
  const t = dictionaries[locale];

  // Same lifetime rules as the anonymization page: the worker is shared and
  // owned by the shell, and a discarded StrictMode mount must stay quiet.
  useEffect(() => {
    let cancelled = false;
    loadAnonymizationFormats()
      .then((loaded) => {
        if (!cancelled) setFormats(loaded);
      })
      .catch(() => {
        if (!cancelled) setError(t["restoration.formatLoadError"]);
      });
    return () => {
      cancelled = true;
    };
  }, [t]);

  useEffect(() => {
    let cancelled = false;
    let unlisten: (() => void) | null = null;
    try {
      void getCurrentWebview()
        .onDragDropEvent((event) => {
          if (event.payload.type !== "drop") return;
          const dropped = event.payload.paths;
          if (dropped && dropped.length > 0) addPaths(dropped);
        })
        .then((unsubscribe) => {
          if (cancelled) {
            void unsubscribe();
            return;
          }
          unlisten = unsubscribe;
        })
        .catch((err) => console.error("Failed to set up drag/drop:", err));
    } catch (err) {
      // Drag and drop is not available in the test environment.
      console.debug("Drag/drop not available:", err);
    }
    return () => {
      cancelled = true;
      if (unlisten) void unlisten();
    };
  }, []);

  function reportBlockingError(message: string) {
    shouldFocusError.current = true;
    setError(message);
  }

  useEffect(() => {
    if (error && shouldFocusError.current) {
      shouldFocusError.current = false;
      errorAlertRef.current?.focus();
    }
  }, [error]);

  function addPaths(added: string[]) {
    setPaths((prev) => [...prev, ...added.filter((p) => !prev.includes(p))]);
    setError(null);
  }

  const pairings = pairDocuments(paths).map((pairing) => ({
    ...pairing,
    keyPath: chosenKeys[pairing.inputPath] ?? pairing.keyPath,
  }));

  const handleSelectFiles = async () => {
    try {
      const selected = await open({
        multiple: true,
        title: t["restoration.selectFiles"],
        filters: [
          {
            name: t["restoration.supportedFormats"],
            extensions: [
              ...formats.map((format) => format.extension.slice(1)),
              KEY_SUFFIX.slice(1),
            ],
          },
        ],
      });
      if (selected) addPaths(Array.isArray(selected) ? selected : [selected]);
    } catch (err) {
      console.error("Failed to select files:", err);
      reportBlockingError(t["restoration.fileSelectError"]);
    }
  };

  const handleChooseKey = async (inputPath: string) => {
    try {
      const selected = await open({
        title: t["restoration.selectKey"],
        filters: [{ name: KEY_SUFFIX, extensions: [KEY_SUFFIX.slice(1)] }],
      });
      if (typeof selected === "string") {
        setChosenKeys((prev) => ({ ...prev, [inputPath]: selected }));
      }
    } catch (err) {
      console.error("Failed to select key:", err);
      reportBlockingError(t["restoration.fileSelectError"]);
    }
  };

  const handleSelectOutput = async () => {
    try {
      const selected = await open({
        directory: true,
        title: t["restoration.selectOutput"],
      });
      if (selected) setOutputDirectory(selected as string);
    } catch (err) {
      console.error("Failed to select output directory:", err);
      reportBlockingError(t["restoration.outputSelectError"]);
    }
  };

  const handleRestore = async () => {
    if (pairings.length === 0 || !outputDirectory || password === "") return;
    setRunning(true);
    setError(null);
    setResults([]);
    setStatusMessage(t["restoration.restoring"]);
    try {
      await restoreDocuments(
        pairings,
        { outputDirectory, password, language: locale },
        (document) => {
          setResults((prev) => [
            ...prev.filter((item) => item.inputPath !== document.inputPath),
            document,
          ]);
          if (document.status === "error") {
            setStatusMessage(
              `${t["restoration.errorPrefix"]} ${basenameOf(document.inputPath)} — ${describe("failure", document.errorCode, document.message, t)}`,
            );
          } else if (document.status === "success") {
            setStatusMessage(
              `${t["restoration.restored"]} — ${basenameOf(document.inputPath)}`,
            );
          }
        },
      );
    } catch (err) {
      reportBlockingError(
        err instanceof Error ? err.message : t["restoration.unknownError"],
      );
    } finally {
      // The password unlocks personal data: it is needed for this call only.
      setPassword("");
      setRunning(false);
    }
  };

  const showResults = results.length > 0 && !running;

  return (
    <div className="anonymization-page">
      <div role="status" aria-live="polite" className="announcement">
        {statusMessage}
      </div>

      {error && (
        <div
          className="error-message"
          role="alert"
          ref={errorAlertRef}
          tabIndex={-1}
        >
          <p>{error}</p>
          <button
            onClick={() => setError(null)}
            aria-label={t["restoration.closeError"]}
          >
            ✕
          </button>
        </div>
      )}

      {showResults ? (
        <section className="results-section">
          <h2>{t["restoration.restored"]}</h2>
          <ul className="result-list">
            {results.map((document) => (
              <li
                key={document.inputPath}
                className={`result-item result-${document.status}`}
              >
                <span className="result-name">
                  {basenameOf(document.inputPath)}
                </span>
                <span className="result-status">
                  {t[`restoration.status.${document.status}`]}
                </span>
                {document.outputPath && (
                  <p className="output-file">
                    {t["restoration.outputPath"]}{" "}
                    <code>{document.outputPath}</code>
                  </p>
                )}
                {document.status === "success" && (
                  <p className="output-preview">
                    {t["restoration.restoredCount"].replace(
                      "{count}",
                      String(document.restored ?? 0),
                    )}
                  </p>
                )}
                {document.missing && document.missing.length > 0 && (
                  <p className="output-preview">
                    {t["restoration.missing"].replace(
                      "{list}",
                      document.missing.join(", "),
                    )}
                  </p>
                )}
                {document.unknown && document.unknown.length > 0 && (
                  <p className="output-preview">
                    {t["restoration.unknown"].replace(
                      "{list}",
                      document.unknown.join(", "),
                    )}
                  </p>
                )}
                {document.notes?.map((note) => (
                  <p key={note} className="output-preview">
                    {describe("note", note, note, t)}
                  </p>
                ))}
                {document.status === "error" && (
                  <p className="result-error">
                    {describe(
                      "failure",
                      document.errorCode,
                      document.message,
                      t,
                    )}
                  </p>
                )}
              </li>
            ))}
          </ul>
          <button
            className="secondary-button"
            onClick={() => {
              setPaths([]);
              setChosenKeys({});
              setResults([]);
              setStatusMessage("");
            }}
          >
            {t["restoration.back"]}
          </button>
        </section>
      ) : (
        <>
          {formats.length > 0 && (
            <section className="format-section">
              <h2>{t["restoration.supportedFormats"]}</h2>
              <p className="format-list">
                {formats.map((format) => format.label).join(", ")}
              </p>
            </section>
          )}

          <div className="file-input-area">
            <button
              className="file-select-button"
              onClick={() => void handleSelectFiles()}
            >
              {t["restoration.selectFiles"]}
            </button>
            {pairings.length === 0 && (
              <p className="drag-hint">{t["restoration.dragHint"]}</p>
            )}
          </div>

          {pairings.length > 0 && (
            <section className="files-section">
              <h2>{t["restoration.selectedFiles"]}</h2>
              <ul className="file-list">
                {pairings.map(({ inputPath, keyPath }) => (
                  <li key={inputPath} className="file-item supported">
                    <span>{basenameOf(inputPath)}</span>
                    <span className="key-preview">
                      {t["restoration.keyFor"].replace(
                        "{name}",
                        basenameOf(keyPath),
                      )}
                    </span>
                    <button
                      className="secondary-button"
                      onClick={() => void handleChooseKey(inputPath)}
                      aria-label={`${t["restoration.chooseKey"]} ${basenameOf(inputPath)}`}
                    >
                      {t["restoration.chooseKey"]}
                    </button>
                    <button
                      className="remove-button"
                      onClick={() =>
                        setPaths((prev) =>
                          prev.filter(
                            (path) => path !== inputPath && path !== keyPath,
                          ),
                        )
                      }
                      aria-label={`${t["restoration.removeFile"]} ${basenameOf(inputPath)}`}
                    >
                      ✕
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <label className="password-field">
            {t["restoration.password"]}
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              aria-describedby="restore-password-help"
              onChange={(event) => setPassword(event.target.value)}
            />
          </label>
          <p id="restore-password-help" className="output-help">
            {t["restoration.passwordHelp"]}
          </p>

          <section className="output-section">
            <button
              className="secondary-button"
              onClick={() => void handleSelectOutput()}
            >
              {outputDirectory
                ? t["restoration.changeOutput"]
                : t["restoration.selectOutput"]}
            </button>
            {outputDirectory && (
              <p className="output-path">
                {t["restoration.outputPath"]} <code>{outputDirectory}</code>
              </p>
            )}
            <p className="output-help">{t["restoration.outputHelp"]}</p>
          </section>

          <button
            className="primary"
            onClick={() => void handleRestore()}
            disabled={
              pairings.length === 0 ||
              password === "" ||
              !outputDirectory ||
              running
            }
          >
            {running ? t["restoration.restoring"] : t["restoration.restore"]}
          </button>
        </>
      )}
    </div>
  );
}
