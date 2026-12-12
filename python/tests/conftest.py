"""Shared fixtures."""

import hashlib
import io
import json
import sys
import tarfile
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from types import SimpleNamespace

import pytest


class FakeVisionServer:
    """An OpenAI-compatible server on 127.0.0.1 that records what it gets."""

    def __init__(self, models=("llava",), reply="Bonjour", fail=False, api_key=None):
        self.models = models
        self.api_key = api_key
        self.reply = reply
        self.fail = fail
        self.requests: list[dict] = []
        server = self

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def _send(self, status, body):
                data = json.dumps(body).encode()
                self.send_response(status)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)

            def _refused(self):
                if server.api_key is None:
                    return False
                if self.headers.get("Authorization") == f"Bearer {server.api_key}":
                    return False
                self._send(401, {"error": "invalid api key"})
                return True

            def do_GET(self):
                if self._refused():
                    return
                if self.path != "/v1/models":
                    self._send(404, {})
                    return
                self._send(200, {"data": [{"id": m} for m in server.models]})

            def do_POST(self):
                if self._refused():
                    return
                length = int(self.headers["Content-Length"])
                server.requests.append(json.loads(self.rfile.read(length)))
                if server.fail or self.path != "/v1/chat/completions":
                    self._send(500, {})
                    return
                self._send(200, {"choices": [{"message": {"content": server.reply}}]})

        self.httpd = HTTPServer(("127.0.0.1", 0), Handler)
        self.url = f"http://127.0.0.1:{self.httpd.server_port}/v1"
        threading.Thread(target=self.httpd.serve_forever, daemon=True).start()

    def close(self):
        self.httpd.shutdown()
        self.httpd.server_close()


@pytest.fixture
def vision_server():
    server = FakeVisionServer()
    yield server
    server.close()


@pytest.fixture
def locked_vision_server():
    """A server that answers only requests carrying its API key."""
    server = FakeVisionServer(api_key="secret-key")
    yield server
    server.close()


class AssetServer:
    """Serves named files over loopback HTTP and counts how often each is fetched."""

    def __init__(self):
        self.files: dict[str, bytes] = {}
        self.hits: dict[str, int] = {}
        server = self

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def do_GET(self):
                name = self.path.lstrip("/")
                server.hits[name] = server.hits.get(name, 0) + 1
                data = server.files.get(name)
                if data is None:
                    self.send_response(404)
                    self.end_headers()
                    return
                self.send_response(200)
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)

        self.httpd = HTTPServer(("127.0.0.1", 0), Handler)
        self.url = f"http://127.0.0.1:{self.httpd.server_port}"
        threading.Thread(target=self.httpd.serve_forever, daemon=True).start()

    def close(self):
        self.httpd.shutdown()
        self.httpd.server_close()


FAKE_ENGINE = Path(__file__).parent / "fixtures" / "fake_llama_server.py"


def _tar_gz(members: dict[str, bytes]) -> bytes:
    buffer = io.BytesIO()
    with tarfile.open(fileobj=buffer, mode="w:gz") as archive:
        for name, data in members.items():
            info = tarfile.TarInfo(name)
            info.size = len(data)
            info.mode = 0o755
            archive.addfile(info, io.BytesIO(data))
    return buffer.getvalue()


@pytest.fixture
def asset_server():
    server = AssetServer()
    yield server
    server.close()


@pytest.fixture
def engine(tmp_path, monkeypatch, asset_server):
    """
    The built-in OCR engine wired to local stand-ins: its files come from
    ``asset_server`` and its server is ``fake_llama_server.py``. Not installed.
    """
    from document_worker import embedded_ocr

    contents = {
        embedded_ocr.MODEL: b"model" * 1000,
        embedded_ocr.MMPROJ: b"mmproj" * 500,
        "engine": _tar_gz({"pkg/llama-server": b"#!engine"}),
    }
    assets = []
    for target, data in contents.items():
        name = target.replace("/", "_")
        asset_server.files[name] = data
        assets.append(
            embedded_ocr.Asset(
                url=f"{asset_server.url}/{name}",
                size=len(data),
                sha256=hashlib.sha256(data).hexdigest(),
                target=target,
            )
        )
    bundle = embedded_ocr.Bundle(assets=tuple(assets), binary="engine/pkg/llama-server")
    log = tmp_path / "engine-requests.jsonl"
    log.touch()
    monkeypatch.setattr(embedded_ocr, "_data_dir", lambda: tmp_path / "ocr")
    monkeypatch.setattr(embedded_ocr, "_bundle", lambda: bundle)
    monkeypatch.setattr(
        embedded_ocr,
        "_engine_command",
        lambda binary: [sys.executable, str(FAKE_ENGINE)],
    )
    monkeypatch.setenv("FAKE_LLAMA_LOG", str(log))
    return SimpleNamespace(
        module=embedded_ocr,
        bundle=bundle,
        home=tmp_path / "ocr",
        server=asset_server,
        requests=lambda: [json.loads(line) for line in log.read_text().splitlines()],
    )


@pytest.fixture
def installed_engine(engine):
    for _ in engine.module.install():
        pass
    return engine
