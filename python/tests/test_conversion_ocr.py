"""Conversion with OCR through a local vision server."""

import pymupdf
import pytest
from PIL import Image

from document_worker.conversion import convert_file
from document_worker.formats import supported_input_formats
from document_worker.ocr import OcrSettings


@pytest.fixture
def png(tmp_path):
    path = tmp_path / "scan.png"
    Image.new("RGB", (40, 20), "white").save(path)
    return path


@pytest.fixture
def scanned_pdf(tmp_path, png):
    """A PDF whose only page is an image: no text layer at all."""
    path = tmp_path / "scan.pdf"
    document = pymupdf.open()
    page = document.new_page()
    page.insert_image(page.rect, filename=str(png))
    document.save(path)
    return path


@pytest.fixture
def output(tmp_path):
    folder = tmp_path / "out"
    folder.mkdir()
    return folder


def settings(server, model="llava"):
    return OcrSettings(server_url=server.url, model=model)


def test_images_are_declared_as_needing_ocr():
    declared = {f.extension: f for f in supported_input_formats()}
    for extension in (".png", ".jpg", ".jpeg"):
        assert declared[extension].requires_optional_component


def test_an_image_without_ocr_is_refused(png, output):
    result = convert_file(png, output)

    assert result.status == "error"
    assert result.error_code == "ocr_required"
    assert list(output.iterdir()) == []


def test_an_image_is_read_by_the_vision_server(png, output, vision_server):
    vision_server.reply = "Facture 42"

    result = convert_file(png, output, ocr=settings(vision_server))

    assert result.status == "success", result.message
    assert "Facture 42" in (output / "scan.md").read_text(encoding="utf-8")
    assert result.notes == []
    assert vision_server.requests[0]["model"] == "llava"


def test_a_scanned_pdf_is_read_by_the_vision_server(scanned_pdf, output, vision_server):
    vision_server.reply = "Contrat de bail"

    result = convert_file(scanned_pdf, output, ocr=settings(vision_server))

    assert result.status == "success", result.message
    assert "Contrat de bail" in (output / "scan.md").read_text(encoding="utf-8")


def test_text_files_do_not_call_the_server(tmp_path, output, vision_server):
    source = tmp_path / "note.txt"
    source.write_text("Bonjour", encoding="utf-8")

    result = convert_file(source, output, ocr=settings(vision_server))

    assert result.status == "success"
    assert vision_server.requests == []


def test_a_missing_model_is_reported_before_converting(
    scanned_pdf, output, vision_server
):
    result = convert_file(scanned_pdf, output, ocr=settings(vision_server, "absent"))

    assert result.error_code == "ocr_model_missing"
    assert vision_server.requests == []
    assert list(output.iterdir()) == []


def test_an_unreachable_server_is_reported(scanned_pdf, output):
    ocr = OcrSettings(server_url="http://127.0.0.1:9/v1", model="llava")

    result = convert_file(scanned_pdf, output, ocr=ocr)

    assert result.error_code == "ocr_server_unreachable"


def test_unread_pages_are_reported_not_hidden(scanned_pdf, output, vision_server):
    vision_server.fail = True

    result = convert_file(scanned_pdf, output, ocr=settings(vision_server))

    assert result.status == "success"
    assert result.notes == ["ocr_incomplete"]


def test_an_unread_image_is_an_error(png, output, vision_server):
    vision_server.fail = True

    result = convert_file(png, output, ocr=settings(vision_server))

    assert result.error_code == "ocr_failed"
    assert list(output.iterdir()) == []


def test_an_image_is_read_by_a_server_that_needs_a_key(
    png, output, locked_vision_server
):
    ocr = OcrSettings(
        server_url=locked_vision_server.url, model="llava", api_key="secret-key"
    )

    result = convert_file(png, output, ocr=ocr)

    assert result.status == "success", result.message


def test_a_missing_key_is_reported_before_converting(png, output, locked_vision_server):
    result = convert_file(png, output, ocr=settings(locked_vision_server))

    assert result.error_code == "ocr_key_refused"
    assert list(output.iterdir()) == []
