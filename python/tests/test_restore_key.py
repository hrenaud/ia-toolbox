"""
The restore key: the one file that can undo an anonymization.

It holds personal data, so it is only ever readable with the password. The
tests pin the properties a user relies on without seeing them: the password is
required, a damaged or edited key is refused rather than half-read, and a wrong
password and a damaged file look the same from outside.
"""

import json

import pytest

from document_worker.anonymization import restore_key
from document_worker.anonymization.model import AdapterError

PLACEHOLDERS = {"[PERSONNE 1]": "Jeanne Martin", "[LIEU 1]": "Bordeaux"}


@pytest.fixture
def key(tmp_path):
    path = tmp_path / "rapport-anonymise.docx.restore"
    restore_key.write_key(path, PLACEHOLDERS, "correct horse")
    return path


def test_a_key_reads_back_with_its_password(key):
    assert restore_key.read_key(key, "correct horse") == PLACEHOLDERS


def test_no_personal_data_is_readable_without_the_password(key):
    content = key.read_text(encoding="utf-8")

    assert "Jeanne" not in content
    assert "Bordeaux" not in content
    assert json.loads(content)["format"] == "ia-toolbox-restore-key"


def test_a_wrong_password_is_refused(key):
    with pytest.raises(AdapterError) as error:
        restore_key.read_key(key, "wrong")

    assert error.value.code == "restore_key_locked"


def test_an_edited_key_is_refused_like_a_wrong_password(key):
    """GCM cannot tell the two apart, and the user could not act on it."""
    data = json.loads(key.read_text(encoding="utf-8"))
    data["document_id"] = "0" * 32
    key.write_text(json.dumps(data), encoding="utf-8")

    with pytest.raises(AdapterError) as error:
        restore_key.read_key(key, "correct horse")

    assert error.value.code == "restore_key_locked"


@pytest.mark.parametrize("content", ["not json", "{}", '{"format": "other"}', "[]"])
def test_a_file_that_is_not_a_key_says_so(tmp_path, content):
    path = tmp_path / "x.restore"
    path.write_text(content, encoding="utf-8")

    with pytest.raises(AdapterError) as error:
        restore_key.read_key(path, "correct horse")

    assert error.value.code == "invalid_restore_key"


def test_a_missing_key_is_reported(tmp_path):
    with pytest.raises(AdapterError) as error:
        restore_key.read_key(tmp_path / "absent.restore", "correct horse")

    assert error.value.code == "restore_key_not_found"


def test_the_error_never_carries_the_password(key):
    with pytest.raises(AdapterError) as error:
        restore_key.read_key(key, "my secret phrase")

    assert "my secret phrase" not in error.value.message
