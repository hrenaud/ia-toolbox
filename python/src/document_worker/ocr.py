"""
A client for an OpenAI-compatible vision server running on this machine.

markitdown-ocr only needs ``client.chat.completions.create(model=, messages=)``
returning ``response.choices[0].message.content``. Writing that here, rather
than installing the ``openai`` package, keeps every remote-service client out
of the worker and lets the worker refuse anything but a loopback address.
Proxies are ignored: one would carry the document off the machine.
"""

import json
import urllib.error
import urllib.request
from dataclasses import dataclass, field
from types import SimpleNamespace
from urllib.parse import urlsplit

_LOOPBACK_HOSTS = ("localhost", "127.0.0.1", "::1")
_opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))


@dataclass(frozen=True)
class OcrSettings:
    """
    Where to send images, and which of the server's models reads them.

    ``api_key`` is for servers that ask for one; it stays out of ``repr`` so
    that it cannot reach a log by accident.
    """

    server_url: str
    model: str
    api_key: str | None = field(default=None, repr=False)


@dataclass(frozen=True)
class EmbeddedOcr:
    """Read images with the built-in engine rather than a server of the user's."""


class OcrError(Exception):
    """An OCR failure the UI can translate. Carries no document data."""

    def __init__(self, code: str):
        super().__init__(code)
        self.code = code


def check_server_url(url: str) -> str:
    """
    Return the server URL without its trailing slash, if it is on this machine.

    Raises:
        OcrError: ``ocr_server_not_local`` for any other address.
    """
    try:
        parts = urlsplit(url)
        local = parts.scheme in ("http", "https") and parts.hostname in _LOOPBACK_HOSTS
    except ValueError:  # e.g. an unclosed IPv6 bracket
        local = False
    if not local:
        raise OcrError("ocr_server_not_local")
    return url.rstrip("/")


def _call(url: str, body: dict | None, timeout: float, api_key: str | None) -> dict:
    data = None if body is None else json.dumps(body).encode()
    headers = {"Content-Type": "application/json"}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"
    request = urllib.request.Request(url, data=data, headers=headers)
    try:
        with _opener.open(request, timeout=timeout) as response:
            return json.load(response)
    except urllib.error.HTTPError as error:
        refused = error.code in (401, 403)
        raise OcrError(
            "ocr_key_refused" if refused else "ocr_server_unreachable"
        ) from None
    except (OSError, ValueError):
        raise OcrError("ocr_server_unreachable") from None


def list_models(
    server_url: str, api_key: str | None = None, timeout: float = 5
) -> list[str]:
    """Return the model names the server offers."""
    reply = _call(check_server_url(server_url) + "/models", None, timeout, api_key)
    try:
        return [model["id"] for model in reply["data"]]
    except (KeyError, TypeError):
        raise OcrError("ocr_server_unreachable") from None


class LocalVisionClient:
    """
    Enough of the OpenAI client for MarkItDown, with a count of failed calls.

    markitdown-ocr swallows a failed call and moves on; ``failures`` is how
    the worker still learns that some text could not be read.
    """

    def __init__(
        self, server_url: str, api_key: str | None = None, timeout: float = 300
    ):
        self._url = check_server_url(server_url) + "/chat/completions"
        self._api_key = api_key
        self._timeout = timeout
        self.failures = 0
        self.chat = SimpleNamespace(completions=SimpleNamespace(create=self._create))

    def _create(self, *, model: str, messages: list, **_ignored):
        try:
            reply = _call(
                self._url,
                {"model": model, "messages": messages},
                self._timeout,
                self._api_key,
            )
            content = reply["choices"][0]["message"]["content"]
        except (OcrError, KeyError, IndexError, TypeError):
            self.failures += 1
            raise OcrError("ocr_failed") from None
        message = SimpleNamespace(content=content)
        return SimpleNamespace(choices=[SimpleNamespace(message=message)])
