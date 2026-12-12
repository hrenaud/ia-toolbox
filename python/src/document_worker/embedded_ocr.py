"""
The built-in OCR engine: GLM-OCR 0.9B served by llama.cpp's ``llama-server``.

Neither ships with the app. ``install`` downloads them on request, pinned by
URL, size and SHA-256, and from then on everything runs on this machine. The
server is started only when a document actually holds an image, listens on
loopback only, and is stopped when the conversion ends so that its memory is
given back between files.

Downloading is the one place the worker goes online. It sends nothing about
the user's documents, and it honours the system proxy because no document
data crosses it.
"""

import errno
import hashlib
import json
import os
import platform
import shutil
import socket
import subprocess
import tarfile
import time
import urllib.request
import zipfile
from contextlib import ExitStack, contextmanager
from dataclasses import dataclass
from pathlib import Path
from types import SimpleNamespace

from document_worker.ocr import LocalVisionClient, OcrError, OcrSettings

# Bump it with any asset below: an older install is then offered again.
VERSION = "glm-ocr-q8_0+llama-b13171"
MODEL_NAME = "glm-ocr"
# GLM-OCR is trained on this exact instruction; a longer one degrades it.
PROMPT = "Text Recognition:"
MODEL = "model/GLM-OCR-Q8_0.gguf"
MMPROJ = "model/mmproj-GLM-OCR-Q8_0.gguf"

# The app's identifier from tauri.conf.json, so files sit beside the app's own.
_APP_ID = "com.ia-toolbox.desktop"
_MARKER = "installed.json"
# Room for the unpacked engine and the filesystem's own rounding.
_HEADROOM = 200 * 1024 * 1024
_CHUNK = 1024 * 1024
_START_TIMEOUT = 120
_local = urllib.request.build_opener(urllib.request.ProxyHandler({}))
# The process of the latest server, kept so that tests can watch it stop.
_last_process: subprocess.Popen | None = None


@dataclass(frozen=True)
class Asset:
    """One pinned download. ``target`` is a file, or ``engine`` for the archive."""

    url: str
    size: int
    sha256: str
    target: str


@dataclass(frozen=True)
class Bundle:
    assets: tuple[Asset, ...]
    binary: str  # relative to the data folder


_HF = "https://huggingface.co/ggml-org/GLM-OCR-GGUF/resolve/65a42de1148dbed2297e922b5dbc7d9b70c36578/"
_LLAMA = "https://github.com/ggml-org/llama.cpp/releases/download/b13171/"

_MODEL_ASSETS = (
    Asset(
        _HF + "GLM-OCR-Q8_0.gguf",
        950433408,
        "45bc244a6446aff850521dc41f18bc8d7105ad5f0c2c8c28af04e7cc4f4d50b1",
        MODEL,
    ),
    Asset(
        _HF + "mmproj-GLM-OCR-Q8_0.gguf",
        484403648,
        "9c4b58e33e316ed142eb5dcb41abec3844d3e6e5dc361ffb782c3fa9d175141f",
        MMPROJ,
    ),
)

_ENGINES = {
    ("Darwin", "arm64"): (
        Asset(
            _LLAMA + "llama-b13171-bin-macos-arm64.tar.gz",
            17281988,
            "2aabc6be47f7287c30c734c6af2118a765b8e1db17bde84af3a34c134561d84b",
            "engine",
        ),
        "engine/llama-b13171/llama-server",
    ),
    ("Darwin", "x86_64"): (
        Asset(
            _LLAMA + "llama-b13171-bin-macos-x64.tar.gz",
            12864698,
            "bae9cd399cb4d676a85c736edbc7c0ef4e186a5be615efd0b8d17bdaaff04b86",
            "engine",
        ),
        "engine/llama-b13171/llama-server",
    ),
    ("Windows", "AMD64"): (
        Asset(
            _LLAMA + "llama-b13171-bin-win-cpu-x64.zip",
            25741203,
            "5d91f747a77f5418ba825ec7f6b7a51c31fdbada720a51ad6ba3c3982525fbef",
            "engine",
        ),
        "engine/llama-server.exe",
    ),
}


def _bundle() -> Bundle | None:
    """What this computer needs, or None where no engine build exists."""
    engine = _ENGINES.get((platform.system(), platform.machine()))
    if engine is None:
        return None
    archive, binary = engine
    return Bundle(assets=(*_MODEL_ASSETS, archive), binary=binary)


def _data_dir() -> Path:
    if os.name == "nt":
        base = Path(os.environ.get("LOCALAPPDATA", Path.home() / "AppData" / "Local"))
    else:
        base = Path.home() / "Library" / "Application Support"
    return base / _APP_ID / "ocr"


def _engine_command(binary: Path) -> list[str]:
    return [str(binary)]


def installed() -> bool:
    try:
        marker = json.loads((_data_dir() / _MARKER).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return False
    return isinstance(marker, dict) and marker.get("version") == VERSION


def status() -> dict:
    bundle = _bundle()
    return {
        "available": bundle is not None,
        "installed": bundle is not None and installed(),
        "download_bytes": sum(a.size for a in bundle.assets) if bundle else 0,
    }


def install():
    """
    Download, verify and unpack the engine, yielding whole percents.

    A file is moved into place only once its checksum matches, so a retry
    after a failure fetches only what is still missing.

    Raises:
        OcrError: ``ocr_engine_unavailable``, ``ocr_disk_full``,
            ``ocr_download_failed`` or ``ocr_download_corrupt``.
    """
    bundle = _bundle()
    if bundle is None:
        raise OcrError("ocr_engine_unavailable")
    home = _data_dir()
    home.mkdir(parents=True, exist_ok=True)
    (home / _MARKER).unlink(missing_ok=True)

    missing = [a for a in bundle.assets if not _in_place(home, a)]
    total = sum(a.size for a in missing)
    if shutil.disk_usage(home).free < total + _HEADROOM:
        raise OcrError("ocr_disk_full")

    done, shown = 0, -1
    for asset in missing:
        for received in _download(asset, home):
            percent = (done + received) * 100 // max(total, 1)
            if percent != shown:
                shown = percent
                yield percent
        done += asset.size

    (home / _MARKER).write_text(json.dumps({"version": VERSION}), encoding="utf-8")
    if shown != 100:
        yield 100


def _in_place(home: Path, asset: Asset) -> bool:
    if asset.target == "engine":
        verified = home / "engine" / ".verified"
        return (
            verified.is_file() and verified.read_text(encoding="utf-8") == asset.sha256
        )
    path = home / asset.target
    return path.is_file() and path.stat().st_size == asset.size


def _download(asset: Asset, home: Path):
    """Fetch one asset to a ``.part`` file, yielding the bytes received so far."""
    part = home / (Path(asset.url).name + ".part")
    digest = hashlib.sha256()
    received = 0
    request = urllib.request.Request(asset.url, headers={"User-Agent": "ia-toolbox"})
    try:
        with (
            urllib.request.urlopen(request, timeout=60, context=_tls()) as response,
            part.open("wb") as file,
        ):
            while chunk := response.read(_CHUNK):
                file.write(chunk)
                digest.update(chunk)
                received += len(chunk)
                yield min(received, asset.size)
    except OSError as error:
        part.unlink(missing_ok=True)
        full = error.errno == errno.ENOSPC
        code = "ocr_disk_full" if full else "ocr_download_failed"
        raise OcrError(code) from None
    except BaseException:
        part.unlink(missing_ok=True)
        raise

    if received != asset.size or digest.hexdigest() != asset.sha256:
        part.unlink(missing_ok=True)
        raise OcrError("ocr_download_corrupt")
    try:
        _put_in_place(part, asset, home)
    except (OSError, tarfile.TarError, zipfile.BadZipFile):
        raise OcrError("ocr_download_corrupt") from None
    finally:
        part.unlink(missing_ok=True)


def _put_in_place(part: Path, asset: Asset, home: Path) -> None:
    if asset.target != "engine":
        target = home / asset.target
        target.parent.mkdir(parents=True, exist_ok=True)
        part.replace(target)
        return
    engine = home / "engine"
    shutil.rmtree(engine, ignore_errors=True)
    engine.mkdir()
    if asset.url.endswith(".zip"):
        with zipfile.ZipFile(part) as archive:
            archive.extractall(engine)
    else:
        with tarfile.open(part) as archive:
            # "data" refuses absolute paths, links out of the folder and devices.
            archive.extractall(engine, filter="data")
    (engine / ".verified").write_text(asset.sha256, encoding="utf-8")


def _tls():
    """Use certifi's roots when present: a frozen worker may not find the OS's."""
    import ssl

    try:
        import certifi

        return ssl.create_default_context(cafile=certifi.where())
    except ImportError:
        return ssl.create_default_context()


def remove() -> None:
    shutil.rmtree(_data_dir(), ignore_errors=True)


@contextmanager
def running_server(timeout: float = _START_TIMEOUT):
    """
    Start ``llama-server`` on a free loopback port and stop it on exit.

    Yields:
        OcrSettings for the running server.

    Raises:
        OcrError: ``ocr_engine_missing`` or ``ocr_engine_failed``.
    """
    global _last_process
    bundle = _bundle()
    if bundle is None or not installed():
        raise OcrError("ocr_engine_missing")
    home = _data_dir()
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        port = probe.getsockname()[1]
    command = [
        *_engine_command(home / bundle.binary),
        "-m", str(home / MODEL),
        "--mmproj", str(home / MMPROJ),
        "--host", "127.0.0.1",
        "--port", str(port),
        # The default context is sized for long chats; one page needs far less.
        "-c", "8192",
        "--temp", "0",
    ]  # fmt: skip
    try:
        process = subprocess.Popen(
            command,
            stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
    except OSError:
        raise OcrError("ocr_engine_failed") from None
    _last_process = process
    try:
        _wait_until_ready(process, port, timeout)
        yield OcrSettings(server_url=f"http://127.0.0.1:{port}/v1", model=MODEL_NAME)
    finally:
        process.terminate()
        try:
            process.wait(timeout=10)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait()


def _wait_until_ready(process: subprocess.Popen, port: int, timeout: float) -> None:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if process.poll() is not None:
            raise OcrError("ocr_engine_failed")
        try:
            with _local.open(f"http://127.0.0.1:{port}/health", timeout=2) as reply:
                if reply.status == 200:
                    return
        except OSError:
            pass  # not listening yet, or still loading the model (503)
        time.sleep(0.2)
    raise OcrError("ocr_engine_failed")


class EmbeddedVisionClient:
    """
    The client markitdown-ocr calls, starting the engine on the first image.

    A document without images never pays for loading the model. A failed start
    is remembered in ``error`` so that the next image fails at once instead of
    waiting for the engine again.
    """

    def __init__(self):
        self._stack = ExitStack()
        self._client: LocalVisionClient | None = None
        self.error: str | None = None
        self.failures = 0
        self.chat = SimpleNamespace(completions=SimpleNamespace(create=self._create))

    def _create(self, **request):
        if self._client is None:
            try:
                if self.error:
                    raise OcrError(self.error)
                settings = self._stack.enter_context(running_server())
            except OcrError as error:
                self.error = error.code
                self.failures += 1
                raise
            self._client = LocalVisionClient(settings.server_url)
        try:
            return self._client.chat.completions.create(**request)
        finally:
            self.failures = self._client.failures

    def close(self) -> None:
        self._stack.close()
