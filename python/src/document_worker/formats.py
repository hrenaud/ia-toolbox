"""Format catalog and metadata for supported document types."""

from dataclasses import dataclass


@dataclass(frozen=True)
class FormatInfo:
    """Metadata for a supported input format."""

    extension: str
    label: str
    requires_optional_component: bool


def supported_input_formats() -> list[FormatInfo]:
    """
    Return the catalog of supported input formats.

    Each format corresponds to a converter available in markitdown 0.1.9.
    Local-file converters are included and remote-service ones excluded.
    Images are flagged: they convert only with the local OCR server.
    """
    return [
        FormatInfo(".txt", "Text", False),
        FormatInfo(".text", "Text", False),
        FormatInfo(".md", "Markdown", False),
        FormatInfo(".markdown", "Markdown", False),
        FormatInfo(".csv", "CSV", False),
        FormatInfo(".html", "HTML", False),
        FormatInfo(".json", "JSON", False),
        FormatInfo(".jsonl", "JSON Lines", False),
        FormatInfo(".epub", "EPUB", False),
        FormatInfo(".docx", "Word Document", False),
        FormatInfo(".xlsx", "Excel Spreadsheet", False),
        FormatInfo(".xls", "Excel 97-2003", False),
        FormatInfo(".pptx", "PowerPoint", False),
        FormatInfo(".pdf", "PDF", False),
        FormatInfo(".ipynb", "Jupyter Notebook", False),
        FormatInfo(".zip", "ZIP Archive", False),
        # Images carry no text of their own: they need the OCR server.
        FormatInfo(".png", "PNG Image", True),
        FormatInfo(".jpg", "JPEG Image", True),
        FormatInfo(".jpeg", "JPEG Image", True),
    ]
