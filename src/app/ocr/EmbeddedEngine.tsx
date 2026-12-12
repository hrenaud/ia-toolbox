import { useEffect, useRef, useState } from "react";
import type { en } from "../locales/en";
import type { OcrSettings } from "../settings";
import { stopClient } from "../worker/sharedClient";
import {
  installOcrEngine,
  ocrEngineStatus,
  removeOcrEngine,
  type OcrEngineStatus,
} from "./ocrApi";

interface Props {
  t: typeof en;
  onChange: (ocr: OcrSettings | null) => void;
}

// The built-in engine: its size and requirements are shown before anything is
// downloaded, and it is used only once it is installed.
export function EmbeddedEngine({ t, onChange }: Props) {
  const [status, setStatus] = useState<OcrEngineStatus | null>(null);
  const [percent, setPercent] = useState<number | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const cancelled = useRef(false);

  function show(next: OcrEngineStatus) {
    setStatus(next);
    onChange(next.installed ? { embedded: true } : null);
  }

  function fail(err: unknown) {
    const code = (err as { code?: string }).code;
    const key = `ocr.failure.${code}` as keyof typeof en;
    setError(t[key] ?? t["ocr.failure.ocr_download_failed"]);
  }

  useEffect(() => {
    ocrEngineStatus().then(show, fail);
    // Asked once, when the user picks this mode.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function download() {
    cancelled.current = false;
    setError(null);
    setMessage("");
    setPercent(0);
    try {
      show(await installOcrEngine(setPercent));
    } catch (err) {
      if (cancelled.current) setMessage(t["ocr.embedded.cancelled"]);
      else fail(err);
    } finally {
      setPercent(null);
    }
  }

  function cancel() {
    // The worker is stopped mid-download; it restarts on the next request.
    cancelled.current = true;
    void stopClient();
  }

  async function remove() {
    setError(null);
    setMessage("");
    try {
      show(await removeOcrEngine());
    } catch (err) {
      fail(err);
    }
  }

  if (!status) {
    return (
      <>
        <p role="status">{error ? "" : t["ocr.embedded.checking"]}</p>
        {error && <p role="alert">{error}</p>}
      </>
    );
  }
  if (!status.available) return <p>{t["ocr.embedded.unavailable"]}</p>;

  const size = new Intl.NumberFormat(document.documentElement.lang || "en", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(status.downloadBytes / 1e9);

  return (
    <>
      {status.installed ? (
        <>
          <p>{t["ocr.embedded.ready"]}</p>
          <button onClick={() => void remove()}>
            {t["ocr.embedded.remove"]}
          </button>
        </>
      ) : (
        <>
          <p>{t["ocr.embedded.size"].replace("{size}", size)}</p>
          <p>{t["ocr.embedded.requirements"]}</p>
          {percent === null ? (
            <button onClick={() => void download()}>
              {t["ocr.embedded.download"]}
            </button>
          ) : (
            <>
              <progress
                max={100}
                value={percent}
                aria-label={t["ocr.embedded.downloading"]}
              />
              <button onClick={cancel}>{t["ocr.embedded.cancel"]}</button>
            </>
          )}
        </>
      )}
      <p role="status">
        {percent === null
          ? message
          : t["ocr.embedded.downloadingPercent"].replace(
              "{percent}",
              String(percent),
            )}
      </p>
      {error && <p role="alert">{error}</p>}
    </>
  );
}
