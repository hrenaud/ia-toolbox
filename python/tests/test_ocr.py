"""The OCR client only talks to a vision server on this machine."""

import pytest

from document_worker.ocr import (
    LocalVisionClient,
    OcrError,
    OcrSettings,
    check_server_url,
    list_models,
)


@pytest.mark.parametrize(
    "url",
    [
        "http://localhost:11434/v1",
        "http://127.0.0.1:1234/v1",
        "http://[::1]:8080/v1",
        "https://localhost/v1/",
    ],
)
def test_loopback_urls_are_accepted(url):
    assert check_server_url(url) == url.rstrip("/")


@pytest.mark.parametrize(
    "url",
    [
        "http://example.com/v1",
        "http://192.168.1.10:11434/v1",
        "https://api.openai.com/v1",
        "http://localhost.example.com/v1",
        "ftp://localhost/v1",
        "localhost:11434",
        "http://[::1/v1",
        "",
    ],
)
def test_remote_or_malformed_urls_are_refused(url):
    with pytest.raises(OcrError) as error:
        check_server_url(url)
    assert error.value.code == "ocr_server_not_local"


def test_list_models_reads_the_server_catalog(vision_server):
    assert list_models(vision_server.url) == ["llava"]


def test_list_models_reports_an_unreachable_server():
    with pytest.raises(OcrError) as error:
        list_models("http://127.0.0.1:9/v1")
    assert error.value.code == "ocr_server_unreachable"


def test_client_answers_like_the_openai_client(vision_server):
    client = LocalVisionClient(vision_server.url)
    messages = [{"role": "user", "content": [{"type": "text", "text": "Lis"}]}]

    response = client.chat.completions.create(model="llava", messages=messages)

    assert response.choices[0].message.content == "Bonjour"
    assert vision_server.requests == [{"model": "llava", "messages": messages}]
    assert client.failures == 0


def test_client_counts_failures_and_still_raises(vision_server):
    vision_server.fail = True
    client = LocalVisionClient(vision_server.url)

    with pytest.raises(OcrError):
        client.chat.completions.create(model="llava", messages=[])

    assert client.failures == 1


def test_client_ignores_proxy_settings(vision_server, monkeypatch):
    # A proxy would carry the document off the machine.
    monkeypatch.setenv("HTTP_PROXY", "http://127.0.0.1:9")
    monkeypatch.setenv("NO_PROXY", "")

    assert list_models(vision_server.url) == ["llava"]


def test_list_models_sends_the_api_key(locked_vision_server):
    assert list_models(locked_vision_server.url, api_key="secret-key") == ["llava"]


@pytest.mark.parametrize("key", [None, "wrong-key"])
def test_a_refused_key_is_reported(locked_vision_server, key):
    with pytest.raises(OcrError) as error:
        list_models(locked_vision_server.url, api_key=key)
    assert error.value.code == "ocr_key_refused"


def test_client_sends_the_api_key(locked_vision_server):
    client = LocalVisionClient(locked_vision_server.url, api_key="secret-key")

    response = client.chat.completions.create(model="llava", messages=[])

    assert response.choices[0].message.content == "Bonjour"


def test_the_api_key_is_never_shown_in_settings():
    settings = OcrSettings(
        server_url="http://localhost/v1", model="llava", api_key="secret-key"
    )
    assert "secret-key" not in repr(settings)
