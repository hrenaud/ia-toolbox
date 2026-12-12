"""Document conversion using MarkItDown."""

from dataclasses import dataclass, field
from pathlib import Path

from document_worker import embedded_ocr
from document_worker.ocr import EmbeddedOcr, OcrError, OcrSettings

PASSWORD_PROTECTED_MESSAGE = (
    "This file is protected by a password. Remove the protection in the "
    "original application, save a copy, then retry."
)

# An encrypted OOXML document is not the ZIP archive its extension promises:
# MS-OFFCRYPTO wraps the package in an OLE2 compound file holding an
# EncryptedPackage stream, whose name the directory stores as UTF-16LE.
_COMPOUND_FILE_MAGIC = b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"
_ENCRYPTED_PACKAGE_STREAM = "EncryptedPackage".encode("utf-16-le")

# .xls is excluded on purpose: Excel 97-2003 is legitimately a compound file,
# so the magic proves nothing there and a readable workbook would be rejected.
_PACKAGE_EXTENSIONS = frozenset({".docx", ".xlsx", ".pptx"})

# Office writes the directory early: the marker sat at offset 1152 in a 35 KB
# document and 8320 in a 643 KB one, so the head read is what actually matches.
# The compound-file format allows the directory at the end too, which the tail
# read covers for a file written by some other tool. Reading two bounded windows
# keeps the check cheap on a large document.
_SNIFF_WINDOW = 64 * 1024

# Reader exceptions are matched by name so that no reader has to be imported
# here, which would break the output isolation this module depends on.
_PASSWORD_ERROR_NAMES = frozenset({"PDFPasswordIncorrect", "PDFEncryptionError"})


@dataclass(frozen=True)
class ConversionResult:
    """Result of a document conversion attempt."""

    status: str  # "success" or "error"
    output_path: str | None = None
    error_code: str | None = None
    message: str | None = None
    notes: list[str] = field(default_factory=list)


_IMAGE_EXTENSIONS = frozenset({".jpg", ".jpeg", ".png"})

# The plugin's own extraction prompt, reused for standalone images: without it
# MarkItDown asks the model for a caption rather than for the text.
_OCR_PROMPT = (
    "Extract all text from this image. "
    "Return ONLY the extracted text, maintaining the original "
    "layout and order. Do not add any commentary or description."
)

_OCR_MESSAGES = {
    "ocr_required": "Set up OCR in Settings to convert images.",
    "ocr_server_not_local": "Use an OCR server on this computer.",
    "ocr_server_unreachable": "Start the local OCR server, then retry.",
    "ocr_key_refused": "Check the local OCR server's API key in Settings.",
    "ocr_model_missing": "Install the OCR model on the local server, then retry.",
    "ocr_failed": "The local OCR server could not read this file.",
    "ocr_engine_unavailable": "The built-in OCR model is not available on this computer.",
    "ocr_engine_missing": "Download the built-in OCR model in Settings, then retry.",
    "ocr_engine_failed": "The built-in OCR model could not start. Close other applications to free memory, then retry.",
    "ocr_download_failed": "Check the internet connection, then retry the download.",
    "ocr_download_corrupt": "The download was damaged. Retry it.",
    "ocr_disk_full": "Free some disk space, then retry the download.",
}


def ocr_error(code: str) -> "ConversionResult":
    return ConversionResult(
        status="error", error_code=code, message=_OCR_MESSAGES[code]
    )


def convert_file(
    input_path: Path,
    output_directory: Path,
    ocr: OcrSettings | EmbeddedOcr | None = None,
) -> ConversionResult:
    """
    Convert a document file to Markdown.

    Converts the input file to Markdown and writes it to the output directory.
    If <stem>.md already exists, uses <stem> (2).md, then (3), etc.

    Arguments:
        input_path: Absolute path to the input file.
        output_directory: Absolute path to the directory for output.
        ocr: The local vision server or the built-in engine to read images
            with, or None for no OCR.

    Returns:
        ConversionResult with status, output_path (if success), or error_code and message.
    """
    # Validate inputs
    if not input_path.is_file():
        return ConversionResult(
            status="error",
            error_code="input_not_found",
            message="Select an existing readable file.",
        )

    if not output_directory.is_dir():
        return ConversionResult(
            status="error",
            error_code="invalid_output_directory",
            message="Select an existing output folder.",
        )

    # Check if format is supported
    from document_worker.formats import supported_input_formats

    supported_exts = {fmt.extension for fmt in supported_input_formats()}
    if input_path.suffix.lower() not in supported_exts:
        return ConversionResult(
            status="error",
            error_code="unsupported_format",
            message="Choose a supported file format.",
        )

    # A protected package fails every reader generically, so it is recognised
    # from its own bytes before conversion is attempted.
    if is_protected_package(input_path):
        return ConversionResult(
            status="error",
            error_code="password_protected",
            message=PASSWORD_PROTECTED_MESSAGE,
        )

    is_image = input_path.suffix.lower() in _IMAGE_EXTENSIONS
    if is_image and ocr is None:
        return ocr_error("ocr_required")

    client, model, prompt = None, None, _OCR_PROMPT
    if isinstance(ocr, EmbeddedOcr):
        if not embedded_ocr.installed():
            return ocr_error("ocr_engine_missing")
        # Starts the engine on the first image only.
        client = embedded_ocr.EmbeddedVisionClient()
        model, prompt = embedded_ocr.MODEL_NAME, embedded_ocr.PROMPT
    elif ocr is not None:
        from document_worker.ocr import LocalVisionClient, list_models

        # Checked up front: the plugin drops a failed call without a word.
        try:
            if ocr.model not in list_models(ocr.server_url, ocr.api_key):
                return ocr_error("ocr_model_missing")
            client = LocalVisionClient(ocr.server_url, ocr.api_key)
        except OcrError as error:
            return ocr_error(error.code)
        model = ocr.model

    # Perform conversion (import here to preserve output isolation)
    try:
        from markitdown import MarkItDown
        from markitdown.converters import (
            CsvConverter,
            DocxConverter,
            EpubConverter,
            HtmlConverter,
            ImageConverter,
            IpynbConverter,
            PdfConverter,
            PlainTextConverter,
            PptxConverter,
            XlsConverter,
            XlsxConverter,
            ZipConverter,
        )

        # Create converter with only local file converters
        converter = MarkItDown(enable_builtins=False, enable_plugins=False)

        # Register converters
        converter.register_converter(PlainTextConverter())
        converter.register_converter(CsvConverter())
        converter.register_converter(HtmlConverter())
        converter.register_converter(EpubConverter())
        converter.register_converter(DocxConverter())
        converter.register_converter(XlsConverter())
        converter.register_converter(XlsxConverter())
        converter.register_converter(PptxConverter())
        converter.register_converter(PdfConverter())
        converter.register_converter(IpynbConverter())
        converter.register_converter(ZipConverter(markitdown=converter))
        if client is not None:
            import markitdown_ocr

            # Registered ahead of the plain PDF and Office converters.
            markitdown_ocr.register_converters(
                converter, llm_client=client, llm_model=model, llm_prompt=prompt
            )
            converter.register_converter(ImageConverter())

        # Convert the file
        # Given per call: the constructor keeps them only with the built-ins.
        llm = (
            {"llm_client": client, "llm_model": model, "llm_prompt": prompt}
            if client is not None
            else {}
        )
        result = converter.convert_local(input_path, **llm)
        text_content = result.text_content
        if is_image and client.failures:
            return ocr_error(getattr(client, "error", None) or "ocr_failed")

    except Exception as error:  # noqa: BLE001 - isolate each file and never expose library exceptions
        if client is not None and client.failures:
            return ocr_error(getattr(client, "error", None) or "ocr_failed")
        # A password failure gets its own code: "check file and folder access"
        # is wrong advice for a file that is readable but encrypted.
        if _is_password_error(error):
            return ConversionResult(
                status="error",
                error_code="password_protected",
                message=PASSWORD_PROTECTED_MESSAGE,
            )

        # Do not expose exception details
        return ConversionResult(
            status="error",
            error_code="processing_failed",
            message="Could not process this file. Check file and folder access, then retry.",
        )
    finally:
        # Stops the built-in engine, if an image started it.
        if isinstance(client, embedded_ocr.EmbeddedVisionClient):
            client.close()

    # Find the next available output filename
    output_path = _find_available_output_path(output_directory, input_path.stem)

    # Write the output
    try:
        with output_path.open("w", encoding="utf-8") as f:
            f.write(text_content)
    except OSError:
        # Clean up partial write
        output_path.unlink(missing_ok=True)
        return ConversionResult(
            status="error",
            error_code="write_failed",
            message="Could not write to the output folder.",
        )

    return ConversionResult(
        status="success",
        output_path=str(output_path),
        notes=["ocr_incomplete"] if client is not None and client.failures else [],
    )


def is_protected_package(input_path: Path) -> bool:
    """
    Report whether a DOCX/XLSX/PPTX is a password-protected package.

    Only the compound-file magic together with the EncryptedPackage stream name
    is accepted as proof. A legacy .doc renamed to .docx carries the magic but
    not the stream, and must stay an ordinary unreadable file.

    Arguments:
        input_path: Absolute path to the input file.

    Returns:
        True when the file is an encrypted Office package.
    """
    if input_path.suffix.lower() not in _PACKAGE_EXTENSIONS:
        return False

    try:
        with input_path.open("rb") as handle:
            head = handle.read(_SNIFF_WINDOW)
            if not head.startswith(_COMPOUND_FILE_MAGIC):
                return False
            if _ENCRYPTED_PACKAGE_STREAM in head:
                return True
            handle.seek(max(0, input_path.stat().st_size - _SNIFF_WINDOW))
            return _ENCRYPTED_PACKAGE_STREAM in handle.read(_SNIFF_WINDOW)
    except OSError:
        return False


def _is_password_error(error: BaseException) -> bool:
    """
    Report whether a conversion failure was a reader's password rejection.

    MarkItDown wraps a converter failure in FileConversionException and keeps
    the original in ``attempts[*].exc_info``, so the reader's exception is not
    on the usual ``__cause__`` chain and both ends have to be walked.

    Arguments:
        error: The exception raised by the conversion attempt.

    Returns:
        True when a reader reported an encrypted or password-protected file.
    """
    pending: list[object] = [error]
    seen: set[int] = set()

    while pending:
        item = pending.pop()
        if id(item) in seen:
            continue
        seen.add(id(item))

        name = item.__name__ if isinstance(item, type) else type(item).__name__
        if name in _PASSWORD_ERROR_NAMES:
            return True

        if isinstance(item, BaseException):
            pending.extend(
                related
                for related in (item.__cause__, item.__context__)
                if related is not None
            )
            for attempt in getattr(item, "attempts", None) or ():
                pending.extend(getattr(attempt, "exc_info", None) or ())

    return False


def _find_available_output_path(output_directory: Path, stem: str) -> Path:
    """
    Find the next available numbered filename for the given stem.

    If <stem>.md exists, tries <stem> (2).md, then (3), etc.

    Arguments:
        output_directory: Directory to create output in.
        stem: The input file stem (filename without extension).

    Returns:
        A Path object for the available output file (not yet created).
    """
    # Try the base name first
    output_path = output_directory / f"{stem}.md"
    if not output_path.exists():
        return output_path

    # Try numbered names
    counter = 2
    while True:
        output_path = output_directory / f"{stem} ({counter}).md"
        if not output_path.exists():
            return output_path
        counter += 1
