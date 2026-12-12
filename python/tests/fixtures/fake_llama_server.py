"""
Stand-in for llama-server: the same flags, /health and chat completions.

Each chat request body is appended as one JSON line to the file named by
FAKE_LLAMA_LOG, so a test can see the prompt and the model the worker sent.
With FAKE_LLAMA_CRASH set it exits at once, like an engine that cannot load.
"""

import argparse
import json
import os
import sys
from http.server import BaseHTTPRequestHandler, HTTPServer

if os.environ.get("FAKE_LLAMA_CRASH"):
    sys.exit(1)

parser = argparse.ArgumentParser()
for flag in ("-m", "--mmproj", "--host", "-c", "--temp"):
    parser.add_argument(flag, required=True)
parser.add_argument("--port", type=int, required=True)
args = parser.parse_args()


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *ignored):
        pass

    def _send(self, status, body):
        data = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        self._send(200 if self.path == "/health" else 404, {"status": "ok"})

    def do_POST(self):
        body = self.rfile.read(int(self.headers["Content-Length"]))
        with open(os.environ["FAKE_LLAMA_LOG"], "ab") as log:
            log.write(body + b"\n")
        self._send(200, {"choices": [{"message": {"content": "Facture 42"}}]})


HTTPServer((args.host, args.port), Handler).serve_forever()
