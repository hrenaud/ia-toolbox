"""
Undoing an anonymization: the restore key and the restored copy.

Restoring is opt-in at anonymization time and only works with the key the app
wrote and its password. The document may have been rewritten by a language
model meanwhile: a placeholder is recognised whatever its case or language, one
the key does not hold is left and reported, and only a document holding none of
the key's placeholders is refused — that is what stops a key being used on the
wrong document.
"""

import zipfile

import pytest

from document_worker.anonymization import pipeline, restore_key
from document_worker.anonymization.model import AdapterError
from document_worker.protocol import KeptDetection

SENTENCE = "Le dossier de Marie Lefebvre a été transmis à la mairie de Bordeaux.\n"
PASSWORD = "correct horse"

W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
S = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"'


def source(tmp_path, name="dossier.txt", text=SENTENCE):
    path = tmp_path / name
    path.write_text(text, encoding="utf-8")
    return path


def package(tmp_path, name, parts):
    path = tmp_path / name
    with zipfile.ZipFile(path, "w") as archive:
        archive.writestr("[Content_Types].xml", "<Types/>")
        for part, data in parts.items():
            archive.writestr(part, data)
    return path


def key_for(tmp_path, placeholders, name="copie.restore"):
    path = tmp_path / name
    restore_key.write_key(path, placeholders, PASSWORD)
    return path


def everything(path):
    return [
        KeptDetection(d.unit_id, d.start, d.end, d.entity_type)
        for d in pipeline.analyze_file(path).detections
    ]


def anonymized(tmp_path, text=SENTENCE, **options):
    path = source(tmp_path, text=text)
    return pipeline.anonymize_file(
        path, tmp_path, everything(path), password=PASSWORD, **options
    ).output_path


class TestAnonymizeWithAKey:
    def test_the_key_is_written_beside_the_copy(self, tmp_path):
        copy = anonymized(tmp_path)

        key = copy.with_name(copy.name + ".restore")
        assert restore_key.read_key(key, PASSWORD) == {
            "[PERSONNE 1]": "Marie Lefebvre",
            "[LIEU 1]": "Bordeaux",
        }

    def test_without_a_password_no_key_is_written(self, tmp_path):
        path = source(tmp_path)

        pipeline.anonymize_file(path, tmp_path, everything(path))

        assert not list(tmp_path.glob("*.restore"))

    def test_masking_cannot_be_restored(self, tmp_path):
        path = source(tmp_path)

        with pytest.raises(AdapterError) as error:
            pipeline.anonymize_file(
                path, tmp_path, [], operator="mask", password=PASSWORD
            )

        assert error.value.code == "invalid_request"
        assert list(tmp_path.iterdir()) == [path]

    def test_the_key_keeps_the_first_form_of_a_value(self, tmp_path):
        text = "Marie Lefebvre, puis MARIE LEFEBVRE.\n"
        path = source(tmp_path, text=text)
        unit = pipeline.analyze_file(path).units[0].id
        kept = [
            KeptDetection(unit, 0, 14, "PERSON"),
            KeptDetection(unit, 21, 35, "PERSON"),
        ]

        copy = pipeline.anonymize_file(
            path, tmp_path, kept, password=PASSWORD
        ).output_path

        key = copy.with_name(copy.name + ".restore")
        assert restore_key.read_key(key, PASSWORD) == {"[PERSONNE 1]": "Marie Lefebvre"}

    def test_a_leftover_key_is_never_overwritten(self, tmp_path):
        """The copy takes a free name so that its key can carry the same one."""
        (tmp_path / "dossier-anonymise.txt.restore").write_text("old", "utf-8")

        copy = anonymized(tmp_path)

        assert copy.name == "dossier-anonymise-2.txt"
        assert (tmp_path / "dossier-anonymise.txt.restore").read_text() == "old"


class TestRestore:
    def test_a_round_trip_gives_the_original_text_back(self, tmp_path):
        copy = anonymized(tmp_path)

        restored = pipeline.restore_file(
            copy, copy.with_name(copy.name + ".restore"), tmp_path, PASSWORD
        )

        assert restored.output_path.name == "dossier-anonymise-restaure.txt"
        assert restored.output_path.read_text(encoding="utf-8") == SENTENCE
        assert restored.restored == 2
        assert restored.missing == ()

    def test_the_name_follows_the_language(self, tmp_path):
        copy = anonymized(tmp_path)

        restored = pipeline.restore_file(
            copy, copy.with_name(copy.name + ".restore"), tmp_path, PASSWORD, "en"
        )

        assert restored.output_path.name == "dossier-anonymise-restored.txt"

    def test_an_edited_and_renamed_copy_is_restored(self, tmp_path):
        copy = anonymized(tmp_path)
        key = copy.with_name(copy.name + ".restore")
        edited = source(
            tmp_path,
            "réponse.txt",
            "Résumé : [PERSONNE 1] habite [LIEU 1]. Contact : [PERSONNE 1].",
        )

        restored = pipeline.restore_file(edited, key, tmp_path, PASSWORD)

        assert restored.output_path.read_text(encoding="utf-8") == (
            "Résumé : Marie Lefebvre habite Bordeaux. Contact : Marie Lefebvre."
        )
        assert restored.restored == 3

    def test_placeholders_deleted_while_editing_are_reported(self, tmp_path):
        key = key_for(tmp_path, {"[PERSONNE 1]": "Jean", "[LIEU 1]": "Caen"})
        path = source(tmp_path, text="Bonjour [PERSONNE 1].")

        restored = pipeline.restore_file(path, key, tmp_path, PASSWORD)

        assert restored.missing == ("[LIEU 1]",)

    def test_a_placeholder_the_key_does_not_hold_is_left_and_reported(self, tmp_path):
        """A model may invent one: the rest of the answer is still restored."""
        key = key_for(tmp_path, {"[PERSONNE 1]": "Jean"})
        path = source(tmp_path, "a.txt", "[PERSONNE 1] et [PERSONNE 3]")

        restored = pipeline.restore_file(path, key, tmp_path, PASSWORD)

        assert restored.output_path.read_text(encoding="utf-8") == (
            "Jean et [PERSONNE 3]"
        )
        assert restored.unknown == ("[PERSONNE 3]",)

    def test_a_translated_placeholder_is_restored(self, tmp_path):
        key = key_for(tmp_path, {"[PERSONNE 1]": "Jean", "[LIEU 1]": "Caen"})
        path = source(tmp_path, "a.txt", "[PERSON 1] lives in [LOCATION 1].")

        restored = pipeline.restore_file(path, key, tmp_path, PASSWORD)

        assert restored.output_path.read_text(encoding="utf-8") == (
            "Jean lives in Caen."
        )
        assert restored.missing == ()
        assert restored.unknown == ()

    def test_the_case_of_a_placeholder_does_not_matter(self, tmp_path):
        key = key_for(tmp_path, {"[TÉLÉPHONE 1]": "01 23 45 67 89"})
        path = source(tmp_path, "a.txt", "Appeler le [téléphone 1] ou [Téléphone 1].")

        restored = pipeline.restore_file(path, key, tmp_path, PASSWORD)

        assert restored.output_path.read_text(encoding="utf-8") == (
            "Appeler le 01 23 45 67 89 ou 01 23 45 67 89."
        )

    def test_a_placeholder_without_brackets_is_left(self, tmp_path):
        """Plain words such as « personne 1 » must never be replaced."""
        key = key_for(tmp_path, {"[PERSONNE 1]": "Jean"})
        path = source(tmp_path, "a.txt", "personne 1 et [PERSONNE 1]")

        restored = pipeline.restore_file(path, key, tmp_path, PASSWORD)

        assert restored.output_path.read_text(encoding="utf-8") == (
            "personne 1 et Jean"
        )

    def test_a_placeholder_split_across_word_runs_is_restored(self, tmp_path):
        key = key_for(tmp_path, {"[PERSONNE 1]": "Jean Dupont"})
        document = (
            f"<w:document {W}><w:body><w:p>"
            "<w:r><w:t>[PERS</w:t></w:r><w:r><w:t>ONNE 1]</w:t></w:r>"
            "</w:p></w:body></w:document>"
        )
        path = package(tmp_path, "lettre.docx", {"word/document.xml": document})

        restored = pipeline.restore_file(path, key, tmp_path, PASSWORD)

        with zipfile.ZipFile(restored.output_path) as archive:
            body = archive.read("word/document.xml").decode()
        assert "Jean Dupont" in body
        assert "PERS" not in body

    def test_placeholders_in_text_the_format_does_not_rewrite(self, tmp_path):
        key = key_for(tmp_path, {"[PERSONNE 1]": "Jean"})
        path = package(
            tmp_path,
            "comptes.xlsx",
            {
                "xl/workbook.xml": f'<workbook {S}><sheets><sheet name="A" '
                'sheetId="1"/></sheets></workbook>',
                "xl/worksheets/sheet1.xml": f"<worksheet {S}><sheetData><row>"
                '<c><f>CONCATENATE("[PERSONNE 1]")</f></c>'
                "</row></sheetData></worksheet>",
            },
        )

        restored = pipeline.restore_file(path, key, tmp_path, PASSWORD)

        assert "placeholders_not_rewritable" in restored.notes

    def test_the_anonymized_copy_is_left_untouched(self, tmp_path):
        copy = anonymized(tmp_path)
        before = copy.read_bytes()

        pipeline.restore_file(
            copy, copy.with_name(copy.name + ".restore"), tmp_path, PASSWORD
        )

        assert copy.read_bytes() == before

    def test_an_existing_restored_copy_is_never_overwritten(self, tmp_path):
        key = key_for(tmp_path, {"[PERSONNE 1]": "Jean"})
        path = source(tmp_path, "a.txt", "[PERSONNE 1]")
        (tmp_path / "a-restaure.txt").write_text("earlier", encoding="utf-8")

        restored = pipeline.restore_file(path, key, tmp_path, PASSWORD)

        assert restored.output_path.name == "a-restaure-2.txt"


class TestWhatIsRefused:
    def test_a_document_without_placeholders(self, tmp_path):
        key = key_for(tmp_path, {"[PERSONNE 1]": "Jean"})

        with pytest.raises(AdapterError) as error:
            pipeline.restore_file(source(tmp_path), key, tmp_path, PASSWORD)

        assert error.value.code == "not_anonymized"

    @pytest.mark.parametrize("token", ["[PERSONNE 2]", "[PERSON 2]", "[LIEU 1]"])
    def test_none_of_the_placeholders_belong_to_the_key(self, tmp_path, token):
        """The document was anonymized with another key."""
        key = key_for(tmp_path, {"[PERSONNE 1]": "Jean"})
        path = source(tmp_path, "a.txt", f"Voir {token} et {token}")

        with pytest.raises(AdapterError) as error:
            pipeline.restore_file(path, key, tmp_path, PASSWORD)

        assert error.value.code == "restore_key_mismatch"
        assert not list(tmp_path.glob("*restaure*"))

    def test_a_wrong_password(self, tmp_path):
        key = key_for(tmp_path, {"[PERSONNE 1]": "Jean"})
        path = source(tmp_path, "a.txt", "[PERSONNE 1]")

        with pytest.raises(AdapterError) as error:
            pipeline.restore_file(path, key, tmp_path, "wrong")

        assert error.value.code == "restore_key_locked"

    def test_an_output_folder_that_is_not_there(self, tmp_path):
        key = key_for(tmp_path, {"[PERSONNE 1]": "Jean"})
        path = source(tmp_path, "a.txt", "[PERSONNE 1]")

        with pytest.raises(AdapterError) as error:
            pipeline.restore_file(path, key, tmp_path / "gone", PASSWORD)

        assert error.value.code == "invalid_output_directory"
