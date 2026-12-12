"""The built-in OCR engine: download, verification, removal and its server."""

import re
from types import SimpleNamespace

import pytest

from document_worker import embedded_ocr
from document_worker.ocr import OcrError


def install(engine):
    return list(engine.module.install())


# --- What is downloaded ----------------------------------------------------


@pytest.mark.parametrize(
    "system,machine",
    [("Darwin", "arm64"), ("Darwin", "x86_64"), ("Windows", "AMD64")],
)
def test_each_supported_platform_has_a_pinned_bundle(monkeypatch, system, machine):
    monkeypatch.setattr(embedded_ocr.platform, "system", lambda: system)
    monkeypatch.setattr(embedded_ocr.platform, "machine", lambda: machine)

    bundle = embedded_ocr._bundle()

    targets = {asset.target for asset in bundle.assets}
    assert {embedded_ocr.MODEL, embedded_ocr.MMPROJ, "engine"} == targets
    for asset in bundle.assets:
        assert asset.url.startswith(
            (
                "https://huggingface.co/ggml-org/GLM-OCR-GGUF/resolve/",
                "https://github.com/ggml-org/llama.cpp/releases/download/b13171/",
            )
        )
        assert re.fullmatch(r"[0-9a-f]{64}", asset.sha256)
        assert asset.size > 0
    assert bundle.binary.startswith("engine/")


@pytest.mark.parametrize(
    "system,machine", [("Linux", "x86_64"), ("Windows", "ARM64"), ("Darwin", "ppc")]
)
def test_other_platforms_have_no_bundle(monkeypatch, system, machine):
    monkeypatch.setattr(embedded_ocr.platform, "system", lambda: system)
    monkeypatch.setattr(embedded_ocr.platform, "machine", lambda: machine)

    assert embedded_ocr._bundle() is None


def test_status_on_an_unsupported_platform(monkeypatch):
    monkeypatch.setattr(embedded_ocr, "_bundle", lambda: None)

    assert embedded_ocr.status() == {
        "available": False,
        "installed": False,
        "download_bytes": 0,
    }


def test_status_before_install_gives_the_download_size(engine):
    size = sum(asset.size for asset in engine.bundle.assets)

    assert engine.module.status() == {
        "available": True,
        "installed": False,
        "download_bytes": size,
    }


def test_install_on_an_unsupported_platform_is_refused(monkeypatch):
    monkeypatch.setattr(embedded_ocr, "_bundle", lambda: None)

    with pytest.raises(OcrError) as error:
        list(embedded_ocr.install())
    assert error.value.code == "ocr_engine_unavailable"


# --- Install ----------------------------------------------------------------


def test_install_downloads_verifies_and_extracts(engine):
    percents = install(engine)

    assert engine.module.status()["installed"] is True
    assert (engine.home / engine.module.MODEL).read_bytes() == b"model" * 1000
    assert (engine.home / engine.bundle.binary).read_bytes() == b"#!engine"
    assert percents == sorted(percents)
    assert percents[-1] == 100
    assert not list(engine.home.rglob("*.part"))


def test_a_corrupt_download_is_refused_and_not_installed(engine):
    name = next(iter(engine.server.files))
    engine.server.files[name] = b"x" * len(engine.server.files[name])

    with pytest.raises(OcrError) as error:
        install(engine)

    assert error.value.code == "ocr_download_corrupt"
    assert engine.module.status()["installed"] is False
    assert not list(engine.home.rglob("*.part"))


def test_an_unreachable_download_is_reported(engine):
    engine.server.files.clear()

    with pytest.raises(OcrError) as error:
        install(engine)

    assert error.value.code == "ocr_download_failed"
    assert engine.module.status()["installed"] is False


def test_install_checks_free_space_first(engine, monkeypatch):
    monkeypatch.setattr(
        embedded_ocr.shutil,
        "disk_usage",
        lambda path: SimpleNamespace(total=10, used=10, free=10),
    )

    with pytest.raises(OcrError) as error:
        install(engine)

    assert error.value.code == "ocr_disk_full"
    assert engine.server.hits == {}


def test_a_retry_keeps_the_files_already_verified(engine):
    engine_name = "engine"
    archive = engine.server.files.pop(engine_name)
    with pytest.raises(OcrError):
        install(engine)

    engine.server.files[engine_name] = archive
    install(engine)

    assert engine.module.status()["installed"] is True
    model_name = engine.module.MODEL.replace("/", "_")
    assert engine.server.hits[model_name] == 1


def test_remove_deletes_every_file(installed_engine):
    installed_engine.module.remove()

    assert installed_engine.module.status()["installed"] is False
    assert not installed_engine.home.exists()


def test_remove_when_nothing_is_installed_is_harmless(engine):
    engine.module.remove()

    assert engine.module.status()["installed"] is False


def test_an_older_install_is_not_taken_for_the_current_one(installed_engine):
    marker = installed_engine.home / "installed.json"
    marker.write_text('{"version": "older"}')

    assert installed_engine.module.status()["installed"] is False


# --- Server -------------------------------------------------------------------


def test_running_server_answers_on_loopback_then_stops(installed_engine):
    with installed_engine.module.running_server() as settings:
        assert re.fullmatch(r"http://127\.0\.0\.1:\d+/v1", settings.server_url)
        process = installed_engine.module._last_process
        assert process.poll() is None

    assert process.poll() is not None


def test_running_server_needs_an_install(engine):
    with pytest.raises(OcrError) as error, engine.module.running_server():
        pass
    assert error.value.code == "ocr_engine_missing"


def test_an_engine_that_cannot_start_is_reported(installed_engine, monkeypatch):
    monkeypatch.setenv("FAKE_LLAMA_CRASH", "1")

    with pytest.raises(OcrError) as error, installed_engine.module.running_server():
        pass
    assert error.value.code == "ocr_engine_failed"


def test_the_client_starts_the_server_only_when_an_image_arrives(installed_engine):
    client = installed_engine.module.EmbeddedVisionClient()
    assert installed_engine.module._last_process is None

    reply = client.chat.completions.create(
        model="glm-ocr", messages=[{"role": "user", "content": "x"}]
    )
    client.close()

    assert reply.choices[0].message.content == "Facture 42"
    assert installed_engine.module._last_process.poll() is not None
    assert client.failures == 0


def test_the_client_counts_a_failed_start(installed_engine, monkeypatch):
    monkeypatch.setenv("FAKE_LLAMA_CRASH", "1")
    client = installed_engine.module.EmbeddedVisionClient()

    for _ in range(2):
        with pytest.raises(OcrError):
            client.chat.completions.create(model="glm-ocr", messages=[])
    client.close()

    assert client.failures == 2
    assert client.error == "ocr_engine_failed"


@pytest.fixture(autouse=True)
def _forget_last_process(monkeypatch):
    monkeypatch.setattr(embedded_ocr, "_last_process", None, raising=False)
