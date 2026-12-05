# OCR through a local vision server — implementation plan

Decisions: memory `ocr-and-deanonymization-decisions`. PR 1 of 2 (the embedded
mini model is PR 2). TDD throughout: each step starts with failing tests.

`markitdown-ocr` sends each image to `client.chat.completions.create(model=,
messages=)` and silently drops failures. The worker supplies its own client
instead of the `openai` package (kept out by `test_dependency_closure.py`):
stdlib HTTP, no proxy, loopback hosts only, and a failure counter so that a
partial OCR is reported instead of hidden.

1. **Client** — `document_worker/ocr.py`: `check_server_url`,
   `LocalVisionClient` (chat completions over urllib, `failures` count),
   `list_models` (GET `/models`). Errors are codes: `ocr_server_not_local`,
   `ocr_server_unreachable`. → verify: `tests/test_ocr.py` against a
   throwaway local HTTP server.
2. **Conversion** — `convert_file(..., ocr=None)`: `.jpg/.jpeg/.png` declared
   with `requires_optional_component`; without OCR they answer
   `ocr_required`. With OCR: model checked first (`ocr_model_missing`),
   plugin converters + `ImageConverter` registered, `ocr_incomplete` note
   when an image could not be read, `ocr_failed` when nothing came back.
   → verify: conversion tests with the fake server.
3. **Protocol** — `convert` takes optional `ocr: {server_url, model}`; new
   `list_ocr_models` (`server_url`) answers `models`. → verify: protocol and
   main tests.
4. **UI** — Settings: OCR off / local server (URL, "Find models", model
   choice), saved locally. Conversion sends it; images become convertible;
   `ocr_*` codes and the note translated FR/EN. → verify: vitest.
5. **Docs** — README (OCR, privacy, PyMuPDF AGPL-3.0), changeset (minor).
6. **Gate** — ruff, pytest, typecheck, vitest, lint, format, cargo checks;
   PyInstaller spec picks up the plugin entry point.
