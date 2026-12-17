import type { Locale } from "./i18n";
import type { ThemePreference } from "./theme";

/** A vision server on this machine, and the model that reads the images. */
export interface OcrServer {
  serverUrl: string;
  model: string;
  /** Only for servers that ask for one. */
  apiKey?: string;
}
/** A server of the user's, or the engine the app downloads itself. */
export type OcrSettings = OcrServer | { embedded: true };
export interface Settings {
  locale: Locale | null;
  theme: ThemePreference;
  /** Null while OCR is off. */
  ocr: OcrSettings | null;
  /** Look for a new version when the app starts. On unless turned off. */
  checkUpdates: boolean;
}
function loadOcr(): OcrSettings | null {
  try {
    const saved = JSON.parse(localStorage.getItem("ia-toolbox.ocr") ?? "null");
    if (saved?.embedded === true) return { embedded: true };
    return typeof saved?.serverUrl === "string" &&
      typeof saved?.model === "string"
      ? {
          serverUrl: saved.serverUrl,
          model: saved.model,
          ...(typeof saved.apiKey === "string" ? { apiKey: saved.apiKey } : {}),
        }
      : null;
  } catch {
    return null;
  }
}
export function loadSettings(): Settings {
  const locale = localStorage.getItem("ia-toolbox.locale");
  const theme = localStorage.getItem("ia-toolbox.theme");
  return {
    locale: locale === "en" || locale === "fr" ? locale : null,
    theme: theme === "light" || theme === "dark" ? theme : "system",
    ocr: loadOcr(),
    checkUpdates: localStorage.getItem("ia-toolbox.checkUpdates") !== "false",
  };
}
export function saveSettings(settings: Settings): void {
  if (settings.locale === null) localStorage.removeItem("ia-toolbox.locale");
  else localStorage.setItem("ia-toolbox.locale", settings.locale);
  if (settings.theme === "system") localStorage.removeItem("ia-toolbox.theme");
  else localStorage.setItem("ia-toolbox.theme", settings.theme);
  if (settings.ocr === null) localStorage.removeItem("ia-toolbox.ocr");
  else localStorage.setItem("ia-toolbox.ocr", JSON.stringify(settings.ocr));
  if (settings.checkUpdates) localStorage.removeItem("ia-toolbox.checkUpdates");
  else localStorage.setItem("ia-toolbox.checkUpdates", "false");
}
