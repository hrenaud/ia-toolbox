"""Shared fixtures."""

import json
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer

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
