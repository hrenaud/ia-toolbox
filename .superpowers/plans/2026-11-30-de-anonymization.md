# De-anonymization — implementation plan

Spec: [2026-11-29-de-anonymization](../specs/2026-11-29-de-anonymization.md).
TDD throughout: each step starts with failing tests.

1. **Key file** — `anonymization/restore_key.py`: `write_key(path, placeholders,
   password)`, `read_key(path, password)`; scrypt + AES-256-GCM via
   `cryptography` (direct dependency). → verify: `tests/test_restore_key.py`
   (round trip, wrong password, tampered key, not a key file).
2. **Anonymize with a key** — `pipeline.anonymize_file(..., password=None)`
   writes `<copy>.restore` with Replace only; copy and key never overwrite;
   the copy is removed if the key cannot be written. → verify: pipeline tests.
3. **Restore** — `pipeline.restore_file(input, key, output_dir, password,
   language)`: binding rule, edits from placeholders, `-restaure`/`-restored`
   copy, report restored count, missing placeholders, notes. → verify: round
   trip per format family (TXT, CSV, DOCX, XLSX, PPTX), edited copy, refusals.
4. **Protocol and worker** — `anonymize` gains `password` (optional, Replace
   only); new `restore` operation (`input_path`, `key_path`,
   `output_directory`, `password`, `language`). → verify: protocol + main tests.
5. **UI** — anonymization checkbox + two password fields + no-recovery warning;
   new `src/features/restoration/` workflow (pairing documents with keys,
   password once per batch, per-document results); FR/EN strings.
   → verify: vitest.
6. **Docs** — README, CHANGELOG via changeset (minor), `operators.py`
   docstring, earlier anonymization spec note.
7. **Gate** — ruff, pytest, typecheck, vitest, lint, format, cargo checks.
