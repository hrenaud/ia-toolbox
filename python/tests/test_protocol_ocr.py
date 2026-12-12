"""OCR settings and model discovery across the JSON-lines boundary."""

import json

import pytest
from PIL import Image
from test_protocol import A_FILE, A_FOLDER, messages, request

from document_worker.main import process_request
from document_worker.ocr import EmbeddedOcr, OcrSettings
from document_worker.protocol import RequestError, parse_request


def parse(item):
    return parse_request(json.dumps(item))


def test_convert_carries_the_ocr_settings():
    ocr = {"server_url": "http://localhost:11434/v1", "model": "llava"}
    parsed = parse(
        request(
            "convert",
            input_path=str(A_FILE),
            output_directory=str(A_FOLDER),
            ocr=ocr,
        )
    )
    assert parsed.ocr == OcrSettings(**ocr)


def test_convert_without_ocr_has_none():
    parsed = parse(
        request("convert", input_path=str(A_FILE), output_directory=str(A_FOLDER))
    )
    assert parsed.ocr is None


@pytest.mark.parametrize(
    "ocr",
    [
        "http://localhost/v1",
        {"server_url": "http://localhost/v1"},
        {"server_url": "http://localhost/v1", "model": ""},
        {"server_url": 1, "model": "llava"},
        {"server_url": "http://localhost/v1", "model": "llava", "api_key": 1},
    ],
)
def test_malformed_ocr_settings_are_refused(ocr):
    item = request(
        "convert", input_path=str(A_FILE), output_directory=str(A_FOLDER), ocr=ocr
    )
    with pytest.raises(RequestError) as error:
        parse(item)
    assert error.value.code == "invalid_request"


def test_convert_carries_the_api_key():
    ocr = {"server_url": "http://localhost/v1", "model": "llava", "api_key": "k"}
    parsed = parse(
        request(
            "convert", input_path=str(A_FILE), output_directory=str(A_FOLDER), ocr=ocr
        )
    )
    assert parsed.ocr == OcrSettings(**ocr)


def test_list_ocr_models_sends_the_api_key(locked_vision_server):
    item = request(
        "list_ocr_models", server_url=locked_vision_server.url, api_key="secret-key"
    )

    assert messages(item)[-1]["models"] == ["llava"]


def test_list_ocr_models_reports_a_refused_key(locked_vision_server):
    event = messages(request("list_ocr_models", server_url=locked_vision_server.url))[
        -1
    ]

    assert event["error_code"] == "ocr_key_refused"


def test_list_ocr_models_needs_a_server_url():
    with pytest.raises(RequestError) as error:
        parse(request("list_ocr_models"))
    assert error.value.code == "invalid_request"


def test_list_ocr_models_answers_the_server_catalog(vision_server):
    item = request("list_ocr_models", server_url=vision_server.url)

    assert messages(item) == [
        {"id": item["id"], "event": "models", "models": ["llava"]}
    ]


@pytest.mark.parametrize(
    "url,code",
    [
        ("http://example.com/v1", "ocr_server_not_local"),
        ("http://127.0.0.1:9/v1", "ocr_server_unreachable"),
    ],
)
def test_list_ocr_models_reports_errors_as_codes(url, code):
    event = messages(request("list_ocr_models", server_url=url))[-1]

    assert event["status"] == "error"
    assert event["error_code"] == code


def test_an_image_converts_through_the_worker(tmp_path, vision_server):
    source = tmp_path / "scan.png"
    Image.new("RGB", (40, 20), "white").save(source)
    item = request(
        "convert",
        input_path=str(source),
        output_directory=str(tmp_path),
        ocr={"server_url": vision_server.url, "model": "llava"},
    )

    result = messages(item)[-1]

    assert result["status"] == "success"
    assert result["notes"] == []
    assert vision_server.requests


# --- Built-in engine ----------------------------------------------------------


def test_convert_can_ask_for_the_built_in_engine():
    parsed = parse(
        request(
            "convert",
            input_path=str(A_FILE),
            output_directory=str(A_FOLDER),
            ocr={"embedded": True},
        )
    )
    assert parsed.ocr == EmbeddedOcr()


@pytest.mark.parametrize("ocr", [{"embedded": False}, {"embedded": "yes"}])
def test_a_malformed_built_in_choice_is_refused(ocr):
    item = request(
        "convert", input_path=str(A_FILE), output_directory=str(A_FOLDER), ocr=ocr
    )
    with pytest.raises(RequestError) as error:
        parse(item)
    assert error.value.code == "invalid_request"


@pytest.mark.parametrize(
    "operation", ["ocr_engine_status", "install_ocr_engine", "remove_ocr_engine"]
)
def test_engine_operations_take_no_fields(operation):
    assert parse(request(operation)).operation == operation


def run(operation):
    return list(process_request(parse(request(operation))))


def test_engine_status_is_reported(engine):
    events = run("ocr_engine_status")

    assert len(events) == 1
    assert events[0]["event"] == "ocr_engine"
    assert events[0]["available"] is True
    assert events[0]["installed"] is False
    assert events[0]["download_bytes"] > 0


def test_install_reports_progress_then_the_new_status(engine):
    events = run("install_ocr_engine")

    progress = [e["percent"] for e in events if e["event"] == "progress"]
    assert progress[-1] == 100
    assert events[-1]["event"] == "ocr_engine"
    assert events[-1]["installed"] is True


def test_a_failed_install_is_an_error_result(engine):
    engine.server.files.clear()

    events = run("install_ocr_engine")

    assert events[-1]["status"] == "error"
    assert events[-1]["error_code"] == "ocr_download_failed"
    assert events[-1]["message"]


def test_remove_reports_the_new_status(installed_engine):
    events = run("remove_ocr_engine")

    assert events == [
        {
            "id": events[0]["id"],
            "event": "ocr_engine",
            "available": True,
            "installed": False,
            "download_bytes": events[0]["download_bytes"],
        }
    ]
