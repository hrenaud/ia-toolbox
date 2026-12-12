# OCR with a built-in model — implementation plan

Decisions: memory `ocr-v2-embedded-model-decisions`. Third OCR mode beside
"off" and "local server". TDD throughout.

GLM-OCR 0.9B (Q8 GGUF + mmproj, MIT) runs in llama.cpp `llama-server` b13171
(MIT). Neither ships in the installer: Settings downloads them on request
(~1.45 GB), pinned by URL, size and SHA-256, then everything runs offline.
GLM-OCR expects the prompt `Text Recognition:` (verified locally).

1. **Engine** — `document_worker/embedded_ocr.py` (stdlib only): per-platform
   bundle (macOS arm64/x64, Windows x64), `status()`, `install()` yielding
   percents (disk check, `.part` + streaming SHA-256, archive extraction,
   `installed.json` written last, verified files kept for a retry),
   `remove()`, `running_server()` (free loopback port, `/health` poll,
   terminate on exit), `EmbeddedVisionClient` starting the server lazily on
   the first image. Codes: `ocr_engine_unavailable`, `ocr_engine_missing`,
   `ocr_engine_failed`, `ocr_download_failed`, `ocr_download_corrupt`,
   `ocr_disk_full`. → verify: tests with a local asset server and a fake
   engine script.
2. **Conversion / protocol** — `ocr: {"embedded": true}` → `EmbeddedOcr`;
   operations `ocr_engine_status`, `install_ocr_engine` (progress),
   `remove_ocr_engine`, all answering an `ocr_engine` event.
3. **UI** — Settings: third choice, size and minimum requirements before
   download, progress bar, cancel (stops the worker), remove. Settings value
   `{embedded: true}`; older saved values stay server settings.
4. **Docs** — README, in-app guide, changeset (minor).
5. **Gate** — ruff, pytest, typecheck, vitest, lint, format, cargo checks.
