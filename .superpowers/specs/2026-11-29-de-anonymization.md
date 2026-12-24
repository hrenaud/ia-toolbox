# De-anonymization

Specification for restoring the personal data in a copy the anonymization
workflow produced. It extends
[document anonymization](2026-10-31-document-anonymization.md) and reverses one
of its rules on purpose: that spec, and the docstring of `operators.py`, say
the value-to-placeholder mapping is never written to disk. This feature writes
it — opt-in, encrypted, and only when the user asks for it.

## Purpose

A user anonymizes a document, works on the copy (shares it, edits it, has a
tool rewrite part of it), then gets the real names back in a new file. The
anonymized copy is never overwritten. Nothing leaves the machine.

## Decisions taken (2026-11-29)

- **Opt-in.** At the confirm step, a checkbox "Allow restoring this document
  later", unchecked by default. Unticked, behaviour is exactly today's: no key
  is written.
- **Password-encrypted key.** Ticking it asks for a password, typed twice. The
  key file is encrypted with it; without the password the file is useless.
  There is no recovery: a forgotten password means the data cannot be
  restored, and the UI says so before the user confirms.
- **Replace only.** The checkbox is available only with the label operator.
  Masking (`●●●●`) cannot be reversed: two values with the same tail mask to
  the same text, and an edited document gives no position to anchor on.
- **Only copies this app anonymized.** A document without a matching key is
  refused, never "best-effort" restored.
- **Edited copies are accepted.** Restoring replaces every placeholder found,
  wherever it now sits, so added or rewritten text around the placeholders is
  fine.

## The key file

Written next to the copy, named after it: `report-anonymized.docx` gets
`report-anonymized.docx.restore`. Same no-overwrite rule as the copy (`-2`,
`-3`), and a key is only written once the copy itself was written.

Content, as JSON:

```json
{
  "format": "ia-toolbox-restore-key",
  "version": 1,
  "document_id": "<random 128-bit id, hex>",
  "kdf": { "name": "scrypt", "n": 131072, "r": 8, "p": 1, "salt": "<b64>" },
  "cipher": { "name": "AES-256-GCM", "nonce": "<b64>" },
  "ciphertext": "<b64>"
}
```

- Only `format`, `version` and `document_id` are readable without the
  password. They identify the key and hold no personal data.
- The plaintext is `{"placeholders": {"[PERSONNE 1]": "Jeanne Martin", …}}`.
- `document_id` is also the GCM associated data, so a key cannot be tampered
  with to claim another document.
- Library: `cryptography` (already in the lock via Presidio's tree; it becomes
  a direct dependency). No custom crypto.

One value has one placeholder, matched case-insensitively (see `replace()`).
The key keeps the form of the **first** occurrence, so `JEANNE MARTIN`
written in capitals elsewhere comes back as `Jeanne Martin`. This is stated
in the README.

## Binding a document to its key

One rule for every format (decided 2026-11-29, replacing an earlier OOXML
custom-property id): nothing hidden is added to the copy. The binding only
stops a document being restored with the wrong key.

- The document is accepted when **at least one placeholder-shaped token** in
  it (`[LABEL n]` with the labels of either language) **belongs to the key**.
  A file anonymized with another key, or never anonymized, is refused.
- Revised 2026-12-24 for answers rewritten by a language model: a token
  matches whatever its case or language (`[Person 1]` → `[PERSONNE 1]`), and a
  token the key does not hold no longer refuses the whole document — it is left
  as it is and reported as `unknown`. Tokens without brackets are never
  matched, so ordinary words are not replaced.
- **Pairing:** a document is paired automatically with `<its name>.restore`
  next to it; otherwise the user picks the key file.
- The UI shows the key's file name before anything is written, so a wrong
  pairing is visible.

`document_id` stays in the key only as GCM associated data and to identify the
key.

## Restoring

1. **Select documents** — the anonymization formats only, plus the key files.
   A document is paired with `<its name>.restore` next to it when there is
   one; otherwise the user picks the key.
2. **Password**, once for the batch. A wrong password is reported per key
   without telling apart "wrong password" and "damaged file" (GCM cannot, and
   the distinction would not help the user).
3. **Output folder**, then restore. Each document succeeds or fails on its own.

Mechanically it reuses the anonymization adapters: `extract()` gives the
rewritable units, each placeholder occurrence becomes an `Edit`, `apply()`
writes the copy. Units that are not rewritable are not touched — that is
where the anonymizer wrote nothing either.

The restored copy is `name-restored` / `name-restaure`, keeping the
extension, never overwriting. A copy named `x-anonymized` becomes
`x-anonymized-restored`: the name says what happened to the file.

Per document, the result reports:

- how many placeholders were restored;
- placeholders of the key no longer present (deleted while editing) — shown,
  not an error.

A placeholder split across formatting runs by an editor (Word can split
`[PERSONNE 1]` into two runs) is still matched: the adapters' text maps join
the runs of a unit, exactly as they do for detection. Placeholders found in
text the format does not rewrite (a formula) are left and reported with a
note.

## Interface

A third workflow, **Restore**, beside Convert and Anonymize, with its own
module (`src/features/restoration/`) and worker operation (`restore`). It owns
no formats of its own: it reads the anonymization list.

Anonymization gains only the checkbox, the two password fields and the key's
path in the success message.

## Security

- The password travels UI → Tauri → worker stdin and is never logged, stored
  or echoed in errors. Same for restored values.
- The worker holds the decrypted mapping only for one call.
- The README explains plainly: the copy plus its key plus the password give
  back the original data; share the copy, never the key.

## Tests

- Round trip per format: anonymize with a key, restore, compare with the
  original text of the replaced spans.
- Edited copy restores; renamed copy restores.
- Refusals: wrong password, tampered key, key of another document, document
  never anonymized, document with an unknown placeholder.
- Mask disables the option; no key is written when the box is unticked.
- The anonymized copy is never modified by restoring.
- UI: password confirmation mismatch, no-recovery warning, FR/EN strings,
  keyboard operation, status text not color-only.
