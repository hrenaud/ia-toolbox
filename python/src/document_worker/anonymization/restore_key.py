"""
The restore key: an encrypted placeholder-to-value mapping.

Written only when the user asks for it, next to the anonymized copy. It is a
re-identification key, so it is never readable without the password: scrypt
derives the AES-256-GCM key, and the key's ``document_id`` is authenticated as
associated data. No error carries the password or a restored value.
"""

import base64
import json
import os
from pathlib import Path

from document_worker.anonymization.model import AdapterError

FORMAT = "ia-toolbox-restore-key"
VERSION = 1

# RFC 7914 interactive-use parameters scaled up: about 128 MiB per derivation,
# a fraction of a second once, for one key per batch.
_SCRYPT = {"n": 2**17, "r": 8, "p": 1}

_LOCKED = "The password is wrong or the key file is damaged."


def write_key(path: Path, placeholders: dict[str, str], password: str) -> None:
    """Encrypt ``placeholders`` with ``password`` and write them to ``path``."""
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM

    salt, nonce = os.urandom(16), os.urandom(12)
    document_id = os.urandom(16).hex()
    plaintext = json.dumps({"placeholders": placeholders}).encode("utf-8")
    ciphertext = AESGCM(_derive(password, salt, _SCRYPT)).encrypt(
        nonce, plaintext, document_id.encode("ascii")
    )
    content = {
        "format": FORMAT,
        "version": VERSION,
        "document_id": document_id,
        "kdf": {"name": "scrypt", **_SCRYPT, "salt": _b64(salt)},
        "cipher": {"name": "AES-256-GCM", "nonce": _b64(nonce)},
        "ciphertext": _b64(ciphertext),
    }
    # "x": a key is never written over another file.
    with open(path, "x", encoding="utf-8") as handle:
        json.dump(content, handle, indent=2)


def read_key(path: Path, password: str) -> dict[str, str]:
    """
    Decrypt a key file.

    Raises:
        AdapterError: ``restore_key_not_found``, ``invalid_restore_key`` for a
            file that is not a key, ``restore_key_locked`` for a wrong
            password or a damaged key — deliberately the same code.
    """
    from cryptography.exceptions import InvalidTag
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM

    try:
        data = json.loads(Path(path).read_text(encoding="utf-8"))
    except FileNotFoundError:
        raise AdapterError(
            "restore_key_not_found", "Select the restore key of this document."
        ) from None
    except (OSError, ValueError):
        raise _not_a_key() from None
    if (
        not isinstance(data, dict)
        or data.get("format") != FORMAT
        or data.get("version") != VERSION
    ):
        raise _not_a_key()

    try:
        kdf, cipher = data["kdf"], data["cipher"]
        if kdf["name"] != "scrypt" or cipher["name"] != "AES-256-GCM":
            raise ValueError
        params = {name: int(kdf[name]) for name in ("n", "r", "p")}
        key = _derive(password, _unb64(kdf["salt"]), params)
        plaintext = AESGCM(key).decrypt(
            _unb64(cipher["nonce"]),
            _unb64(data["ciphertext"]),
            str(data["document_id"]).encode("ascii"),
        )
        placeholders = json.loads(plaintext)["placeholders"]
    except (InvalidTag, KeyError, TypeError, ValueError, MemoryError):
        raise AdapterError("restore_key_locked", _LOCKED) from None
    return {str(name): str(value) for name, value in placeholders.items()}


def _derive(password: str, salt: bytes, params: dict[str, int]) -> bytes:
    from cryptography.hazmat.primitives.kdf.scrypt import Scrypt

    return Scrypt(salt=salt, length=32, **params).derive(password.encode("utf-8"))


def _not_a_key() -> AdapterError:
    return AdapterError("invalid_restore_key", "This file is not a restore key.")


def _b64(value: bytes) -> str:
    return base64.b64encode(value).decode("ascii")


def _unb64(value) -> bytes:
    return base64.b64decode(value, validate=True)
