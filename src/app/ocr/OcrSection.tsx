import { useState } from "react";
import type { en } from "../locales/en";
import type { OcrSettings } from "../settings";
import { EmbeddedEngine } from "./EmbeddedEngine";
import { listOcrModels } from "./ocrApi";

// Ollama's address; LM Studio users change the port.
const DEFAULT_SERVER = "http://localhost:11434/v1";

interface Props {
  t: typeof en;
  ocr: OcrSettings | null;
  onChange: (ocr: OcrSettings | null) => void;
}

// Nothing is contacted until the user asks for the models, and the worker
// refuses any address that is not this computer.
export function OcrSection({ t, ocr, onChange }: Props) {
  const server = ocr && !("embedded" in ocr) ? ocr : null;
  const [mode, setMode] = useState(
    ocr === null ? "off" : server ? "local" : "embedded",
  );
  const [serverUrl, setServerUrl] = useState(
    server?.serverUrl ?? DEFAULT_SERVER,
  );
  const [apiKey, setApiKey] = useState(server?.apiKey ?? "");
  const [models, setModels] = useState<string[]>(server ? [server.model] : []);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function forget() {
    setModels([]);
    setError(null);
    if (ocr) onChange(null);
  }

  async function findModels() {
    setSearching(true);
    setError(null);
    try {
      const found = await listOcrModels(serverUrl, apiKey || undefined);
      setModels(found);
      if (found.length === 0) setError(t["ocr.noModels"]);
    } catch (err) {
      const code = (err as { code?: string }).code;
      const key = `ocr.failure.${code}` as keyof typeof en;
      setModels([]);
      setError(t[key] ?? t["ocr.failure.ocr_server_unreachable"]);
    } finally {
      setSearching(false);
    }
  }

  return (
    <section aria-labelledby="ocr-title" className="settings-ocr">
      <h3 id="ocr-title">{t["ocr.title"]}</h3>
      <p className="muted">{t["ocr.help"]}</p>
      <label htmlFor="ocr-mode">{t["ocr.mode"]}</label>
      <select
        id="ocr-mode"
        value={mode}
        onChange={(event) => {
          setMode(event.target.value);
          setModels([]);
          setError(null);
          onChange(null);
        }}
      >
        <option value="off">{t["ocr.off"]}</option>
        <option value="embedded">{t["ocr.embedded"]}</option>
        <option value="local">{t["ocr.local"]}</option>
      </select>
      {mode === "embedded" && <EmbeddedEngine t={t} onChange={onChange} />}
      {mode === "local" && (
        <>
          <label htmlFor="ocr-server">{t["ocr.server"]}</label>
          <input
            id="ocr-server"
            type="url"
            value={serverUrl}
            onChange={(event) => {
              setServerUrl(event.target.value);
              forget();
            }}
          />
          <label htmlFor="ocr-api-key">{t["ocr.apiKey"]}</label>
          <input
            id="ocr-api-key"
            type="password"
            autoComplete="off"
            value={apiKey}
            onChange={(event) => {
              setApiKey(event.target.value);
              forget();
            }}
          />
          <button
            onClick={() => void findModels()}
            disabled={searching || serverUrl.trim() === ""}
          >
            {t["ocr.findModels"]}
          </button>
          <p role="status">{searching ? t["ocr.searching"] : ""}</p>
          {error && <p role="alert">{error}</p>}
          {models.length > 0 && (
            <>
              <label htmlFor="ocr-model">{t["ocr.model"]}</label>
              <select
                id="ocr-model"
                value={server?.model ?? ""}
                onChange={(event) =>
                  onChange(
                    event.target.value
                      ? {
                          serverUrl,
                          model: event.target.value,
                          ...(apiKey ? { apiKey } : {}),
                        }
                      : null,
                  )
                }
              >
                <option value="">{t["ocr.chooseModel"]}</option>
                {models.map((model) => (
                  <option key={model} value={model}>
                    {model}
                  </option>
                ))}
              </select>
            </>
          )}
        </>
      )}
    </section>
  );
}
