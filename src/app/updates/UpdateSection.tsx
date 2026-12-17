import { useState } from "react";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import { version } from "../../../package.json";
import type { en } from "../locales/en";

type State =
  | { step: "idle" }
  | { step: "checking" }
  | { step: "upToDate" }
  | { step: "available"; update: Update }
  | { step: "downloading"; percent: number | null }
  | { step: "ready" }
  | { step: "checkFailed" }
  | { step: "installFailed" };

// The section never checks on its own: the app shell checks once at startup
// (unless turned off) and passes what it found. Downloading always waits for
// the user.
export function UpdateSection({
  t,
  found,
  checkAtStartup,
  onCheckAtStartupChange,
}: {
  t: typeof en;
  found?: Update | null;
  checkAtStartup?: boolean;
  onCheckAtStartupChange?: (value: boolean) => void;
}) {
  const [current, setState] = useState<State>({ step: "idle" });
  // An update found at startup stands in for a check the user did not run.
  const state: State =
    current.step === "idle" && found
      ? { step: "available", update: found }
      : current;

  async function checkForUpdate() {
    setState({ step: "checking" });
    try {
      const update = await check();
      setState(update ? { step: "available", update } : { step: "upToDate" });
    } catch {
      setState({ step: "checkFailed" });
    }
  }

  async function install(update: Update) {
    let total = 0;
    let received = 0;
    setState({ step: "downloading", percent: null });
    try {
      await update.downloadAndInstall((event) => {
        if (event.event === "Started") total = event.data.contentLength ?? 0;
        if (event.event === "Progress") received += event.data.chunkLength;
        setState({
          step: "downloading",
          percent: total ? Math.round((received / total) * 100) : null,
        });
      });
      setState({ step: "ready" });
    } catch {
      setState({ step: "installFailed" });
    }
  }

  const status = {
    idle: "",
    checking: t["updates.checking"],
    upToDate: t["updates.upToDate"],
    available:
      state.step === "available"
        ? t["updates.available"].replace("{version}", state.update.version)
        : "",
    downloading:
      state.step === "downloading" && state.percent !== null
        ? t["updates.downloadingPercent"].replace(
            "{percent}",
            String(state.percent),
          )
        : t["updates.downloading"],
    ready: t["updates.ready"],
    checkFailed: t["updates.checkFailed"],
    installFailed: t["updates.installFailed"],
  }[state.step];

  return (
    <section aria-labelledby="updates-title" className="settings-updates">
      <h3 id="updates-title">{t["updates.title"]}</h3>
      <p className="muted">
        {t["updates.installed"].replace("{version}", version)}
      </p>
      <p role="status">{status}</p>
      {state.step === "available" && state.update.body && (
        <p className="muted">{state.update.body}</p>
      )}
      {state.step === "available" ? (
        <button onClick={() => void install(state.update)}>
          {t["updates.install"]}
        </button>
      ) : state.step === "ready" ? (
        <button onClick={() => void relaunch()}>{t["updates.restart"]}</button>
      ) : (
        <button
          onClick={() => void checkForUpdate()}
          disabled={state.step === "checking" || state.step === "downloading"}
        >
          {t["updates.check"]}
        </button>
      )}
      {onCheckAtStartupChange && (
        <label className="settings-check">
          <input
            type="checkbox"
            checked={checkAtStartup}
            onChange={(event) => onCheckAtStartupChange(event.target.checked)}
          />
          <span>{t["updates.atStartup"]}</span>
        </label>
      )}
    </section>
  );
}
