"""
The two calls the protocol makes, and everything between them.

Anonymization is two round trips because the user decides in the middle:
``analyze_file`` reports what a document contains, ``anonymize_file`` takes back
the subset the user kept and writes a copy. Nothing is held between them. The
document is read twice, which is the point — a document edited or moved while
the user was reviewing it is noticed at write time instead of producing a copy
of content that no longer exists.

``restore_file`` is the way back, for a copy written with a restore key.

Failures are ``AdapterError``, which already carries the code the UI translates.
No failure carries a path, a detection or a library message.
"""

import re
from collections.abc import Iterable
from dataclasses import dataclass
from pathlib import Path

from document_worker.anonymization.model import (
    AdapterError,
    Detection,
    Edit,
    TextUnit,
)
from document_worker.protocol import KeptDetection

# The copy's name says what it is, in the user's language, and keeps the source
# extension: an anonymized DOCX is still a DOCX.
_SUFFIXES = {"fr": "-anonymise", "en": "-anonymized"}
_RESTORED_SUFFIXES = {"fr": "-restaure", "en": "-restored"}
KEY_SUFFIX = ".restore"

_STALE = "The document changed since it was analyzed. Analyze it again, then retry."


@dataclass(frozen=True)
class Analysis:
    """
    What a document contains, for the user to judge.

    Attributes:
        language: The language the names were read in, whether it was given or
            guessed. Reported back so the review screen can show it and let a
            user correct it: a wrong guess is a whole document read by the
            wrong model, and the user is the only one who can see that.
    """

    units: list[TextUnit]
    detections: list[Detection]
    notes: tuple[str, ...]
    language: str = "fr"


@dataclass(frozen=True)
class Written:
    """The copy that was written, its restore key if any, and what it misses."""

    output_path: Path
    notes: tuple[str, ...]
    key_path: Path | None = None


@dataclass(frozen=True)
class Restored:
    """
    A restored copy and what the user should check in it.

    Attributes:
        restored: How many placeholder occurrences were given their value back.
        missing: Placeholders of the key the document no longer contains —
            deleted while it was edited. Labels only, never values.
        unknown: Placeholders in the document the key does not hold, such as
            one a language model invented. Left as they are.
    """

    output_path: Path
    restored: int
    missing: tuple[str, ...]
    unknown: tuple[str, ...]
    notes: tuple[str, ...]


def analyze_file(input_path: Path, language: str | None = None) -> Analysis:
    """
    Read a document and report the personal data in it. Writes nothing.

    Arguments:
        input_path: Absolute path to the document to analyze.
        language: The language to read the names in. Guessed from the text
            when not given, which is the case until a user corrects it.

    Returns:
        The units, the detections in them, the language the names were read
        in, and the notes about content that is not analyzed.

    Raises:
        AdapterError: The document cannot be read in this format.
    """
    from document_worker.anonymization.detection import detect, guess_language

    adapter = _adapter_for(input_path)
    extraction = adapter.extract(input_path)
    language = language or guess_language(
        "\n".join(unit.text for unit in extraction.units)
    )
    return Analysis(
        units=extraction.units,
        # Units the format never rewrites are analyzed too. Their detections are
        # shown and not offered for replacement, which is the whole reason the
        # user can be told a formula still holds a name.
        detections=detect(extraction.units, language=language),
        notes=extraction.notes,
        language=language,
    )


def anonymize_file(
    input_path: Path,
    output_directory: Path,
    kept: Iterable[KeptDetection],
    operator: str = "replace",
    language: str = "fr",
    password: str | None = None,
) -> Written:
    """
    Write an anonymized copy, replacing only what the user kept.

    Arguments:
        input_path: The document, read again here and never written to.
        output_directory: Where the copy goes.
        kept: The detections the user kept, in their units' offset spaces.
        operator: "replace" or "mask".
        language: Language of the placeholders and of the copy's name.
        password: When given, also write an encrypted restore key next to the
            copy. Replace only: a mask cannot be reversed.

    Returns:
        The paths written and the notes about content the copy does not cover.

    Raises:
        AdapterError: The document or the folder cannot be used, or the kept
            detections no longer fit the document.
    """
    from document_worker.anonymization import operators

    if operator not in ("replace", "mask"):
        raise AdapterError("invalid_request", "Choose a supported operator.")
    if password is not None and operator != "replace":
        raise AdapterError(
            "invalid_request", "Only labelled placeholders can be restored."
        )

    adapter = _adapter_for(input_path)
    if not output_directory.is_dir():
        raise AdapterError(
            "invalid_output_directory", "Select an existing output folder."
        )

    extraction = adapter.extract(input_path)
    detections = _resolve(extraction.units, kept)
    edits = (
        operators.replace(detections, language=language)
        if operator == "replace"
        else operators.mask(detections)
    )

    output_path = _output_path(
        output_directory, input_path, _SUFFIXES[language], keyed=password is not None
    )
    _write(adapter, input_path, edits, output_path)
    if password is None:
        return Written(output_path, extraction.notes)

    from document_worker.anonymization.restore_key import write_key

    # One value, one placeholder: the key keeps the first form it was seen in.
    placeholders: dict[str, str] = {}
    for detection, edit in zip(detections, edits):
        placeholders.setdefault(edit.replacement, detection.text)
    key_path = output_path.with_name(output_path.name + KEY_SUFFIX)
    try:
        write_key(key_path, placeholders, password)
    except OSError as error:
        # A copy whose key was promised but not written cannot be restored.
        output_path.unlink(missing_ok=True)
        raise AdapterError(
            "write_failed", "Could not write to the output folder."
        ) from error
    return Written(output_path, extraction.notes, key_path)


def restore_file(
    input_path: Path,
    key_path: Path,
    output_directory: Path,
    password: str,
    language: str = "fr",
) -> Restored:
    """
    Write a copy of an anonymized document with its placeholders' values back.

    The document may have been edited, renamed or rewritten by a language
    model since it was anonymized. A placeholder is recognised whatever its
    case or language (``[Person 1]`` for ``[PERSONNE 1]``); one the key does
    not hold is left and reported. The document is refused only when none of
    its placeholders belongs to the key: that is what stops a key being used
    on another document.

    Arguments:
        input_path: The anonymized document, never written to.
        key_path: Its restore key.
        output_directory: Where the restored copy goes.
        password: The key's password. Never logged or reported.
        language: Language of the restored copy's name.

    Raises:
        AdapterError: The document, the key or the folder cannot be used, or
            the document does not belong to this key.
    """
    from document_worker.anonymization.restore_key import read_key

    adapter = _adapter_for(input_path)
    if not output_directory.is_dir():
        raise AdapterError(
            "invalid_output_directory", "Select an existing output folder."
        )
    placeholders = read_key(key_path, password)
    extraction = adapter.extract(input_path)

    pattern = _placeholder_pattern(placeholders)
    forms = _placeholder_forms(placeholders)
    tokens = [
        match.group(0)
        for unit in extraction.units
        for match in pattern.finditer(unit.text)
    ]
    if not tokens:
        raise AdapterError(
            "not_anonymized", "This document holds no placeholder to restore."
        )
    found = {forms[token.casefold()] for token in tokens if token.casefold() in forms}
    if not found:
        raise AdapterError(
            "restore_key_mismatch", "This document was not anonymized with this key."
        )

    edits = [
        Edit(
            unit.id,
            match.start(),
            match.end(),
            placeholders[forms[match.group(0).casefold()]],
        )
        for unit in extraction.units
        if unit.rewritable
        for match in pattern.finditer(unit.text)
        if match.group(0).casefold() in forms
    ]
    notes = extraction.notes
    if any(
        not unit.rewritable and pattern.search(unit.text) for unit in extraction.units
    ):
        notes += ("placeholders_not_rewritable",)

    output_path = _output_path(
        output_directory, input_path, _RESTORED_SUFFIXES[language]
    )
    _write(adapter, input_path, edits, output_path)
    return Restored(
        output_path,
        restored=len(edits),
        missing=tuple(name for name in placeholders if name not in found),
        unknown=tuple(dict.fromkeys(t for t in tokens if t.casefold() not in forms)),
        notes=notes,
    )


def _placeholder_pattern(placeholders: dict[str, str]) -> re.Pattern:
    """
    Match every placeholder-shaped token: ``[LABEL n]`` with a label of either
    language, or of this key. A token from another key is matched too, which is
    how such a document is refused.
    """
    from document_worker.anonymization.operators import known_labels

    labels = known_labels() | {
        name[1:].rsplit(" ", 1)[0] for name in placeholders if name.startswith("[")
    }
    alternatives = "|".join(re.escape(label) for label in sorted(labels, key=len)[::-1])
    return re.compile(rf"\[(?:{alternatives}) \d+\]", re.IGNORECASE)


def _placeholder_forms(placeholders: dict[str, str]) -> dict[str, str]:
    """
    Map every form a placeholder may take once a model has rewritten the
    document — any case, either language — to the key's own placeholder.
    """
    from document_worker.anonymization.operators import translations

    forms = {}
    for name in placeholders:
        label, _, number = name[1:-1].rpartition(" ")
        for other in translations(label):
            forms[f"[{other} {number}]".casefold()] = name
    return forms


def _write(adapter, input_path: Path, edits: list[Edit], output_path: Path) -> None:
    """Apply ``edits`` to a copy, leaving nothing behind when that fails."""
    try:
        adapter.apply(input_path, edits, output_path)
    except ValueError as error:
        # The document was read a second time and the offsets no longer fit it.
        output_path.unlink(missing_ok=True)
        raise AdapterError("document_changed", _STALE) from error
    except OSError as error:
        output_path.unlink(missing_ok=True)
        raise AdapterError(
            "write_failed", "Could not write to the output folder."
        ) from error


def _adapter_for(input_path: Path):
    """Return the adapter for this document, or say why there is none."""
    if not input_path.is_file():
        raise AdapterError("input_not_found", "Select an existing readable file.")

    # A protected package fails every reader generically, so it is recognised
    # from its own bytes rather than reported as an unreadable file.
    from document_worker.conversion import (
        PASSWORD_PROTECTED_MESSAGE,
        is_protected_package,
    )

    if is_protected_package(input_path):
        raise AdapterError("password_protected", PASSWORD_PROTECTED_MESSAGE)

    from document_worker.anonymization.formats import anonymization_adapter

    adapter = anonymization_adapter(input_path)
    if adapter is None:
        raise AdapterError(
            "unsupported_format", "Choose a format the anonymizer can rewrite."
        )
    return adapter


def _resolve(units: list[TextUnit], kept: Iterable[KeptDetection]) -> list[Detection]:
    """
    Turn the kept detections back into detections of this document.

    The text comes from the document rather than from the request, because the
    operators need it — Replace numbers placeholders per distinct value, Mask
    keeps a tail — and a request that could assert what a span contains could
    assert something the document does not say.

    Raises:
        AdapterError: A detection names a unit that is not there, or offsets
            outside it, or text this format does not rewrite.
    """
    by_id = {unit.id: unit for unit in units}
    resolved = []
    for item in kept:
        unit = by_id.get(item.unit_id)
        if unit is None or item.end > len(unit.text):
            raise AdapterError("document_changed", _STALE)
        if not unit.rewritable:
            raise AdapterError(
                "not_rewritable", "This text cannot be rewritten in this format."
            )
        resolved.append(
            Detection(
                unit.id,
                item.start,
                item.end,
                item.entity_type,
                1.0,
                unit.text[item.start : item.end],
            )
        )
    return resolved


def _output_path(
    output_directory: Path, source: Path, suffix: str, keyed: bool = False
) -> Path:
    """
    Name the copy, never taking a name that is already on disk.

    An existing file is never overwritten and the source is never written to.
    With ``keyed``, the name is also free for the key, which is named after the
    copy so the two are paired by name.
    """

    def taken(path: Path) -> bool:
        return path.exists() or (
            keyed and path.with_name(path.name + KEY_SUFFIX).exists()
        )

    stem = f"{source.stem}{suffix}"
    candidate = output_directory / f"{stem}{source.suffix}"
    counter = 2
    while taken(candidate):
        candidate = output_directory / f"{stem}-{counter}{source.suffix}"
        counter += 1
    return candidate
