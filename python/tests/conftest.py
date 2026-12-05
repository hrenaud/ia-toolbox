"""Shared fixtures."""

import json
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer

import pytest


class FakeVisionServer:
    """An OpenAI-compatible server on 127.0.0.1 that records what it gets."""

    def __init__(self, models=("llava",), reply="Bonjour", fail=False):
        self.models = models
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

            def do_GET(self):
                if self.path != "/v1/models":
                    self._send(404, {})
                    return
                self._send(200, {"data": [{"id": m} for m in server.models]})

            def do_POST(self):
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
