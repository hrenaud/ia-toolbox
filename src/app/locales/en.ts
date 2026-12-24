export const en = {
  appName: "IA Toolbox",
  tagline: "Your documents, on your computer",
  skip: "Skip to content",
  workflows: "Document tools",
  convert: "Convert to Markdown",
  anonymize: "Anonymize documents",
  convertDescription:
    "Turn documents into readable Markdown for your notes and writing.",
  anonymizeDescription:
    "Review personal information and create an anonymized copy of your documents.",
  restore: "Restore anonymized documents",
  restoreDescription:
    "Put the original information back into a copy you anonymized, using its restore key and password.",
  local: "Designed for local processing",
  privacy: "Your documents stay on your computer.",
  settings: "Settings",
  preferences: "Choose your language and appearance.",
  language: "Language",
  appearance: "Appearance",
  system: "System",
  english: "English",
  french: "Français",
  light: "Light",
  dark: "Dark",
  close: "Close settings",
  saved: "Changes are saved on this computer.",
  // Text recognition (OCR)
  "ocr.title": "Text recognition (OCR)",
  "ocr.help":
    "Reads images and scanned pages with a vision model running on this computer: the built-in model, downloaded once, or your own server such as Ollama or LM Studio. Documents never leave this computer.",
  "ocr.mode": "Text recognition",
  "ocr.off": "Off",
  "ocr.local": "Vision server on this computer",
  "ocr.embedded": "Built-in model (download once)",
  "ocr.embedded.checking": "Checking the built-in model…",
  "ocr.embedded.unavailable":
    "The built-in model is not available on this computer. Use a vision server instead.",
  "ocr.embedded.size":
    "The model and its engine take {size} GB to download. After that, text recognition works offline.",
  "ocr.embedded.requirements":
    "Minimum: 4 GB of RAM, free disk space for the download, macOS (Apple silicon or Intel) or 64-bit Windows.",
  "ocr.embedded.download": "Download the model",
  "ocr.embedded.downloading": "Model download",
  "ocr.embedded.downloadingPercent": "Downloading and checking… {percent}%",
  "ocr.embedded.cancel": "Cancel the download",
  "ocr.embedded.cancelled":
    "Download cancelled. Files already checked are kept for next time.",
  "ocr.embedded.ready":
    "The built-in model is ready. Images and scans will be read on this computer.",
  "ocr.embedded.remove": "Remove the model",
  "ocr.failure.ocr_engine_unavailable":
    "The built-in model is not available on this computer. Use a vision server instead.",
  "ocr.failure.ocr_download_failed":
    "The download did not finish. Check the internet connection, then try again.",
  "ocr.failure.ocr_download_corrupt":
    "The downloaded files were damaged and were deleted. Try again.",
  "ocr.failure.ocr_disk_full":
    "There is not enough free disk space. Free some space, then try again.",
  "ocr.server": "Server address",
  "ocr.apiKey": "API key (only if the server asks for one)",
  "ocr.findModels": "Find models",
  "ocr.searching": "Looking for models…",
  "ocr.model": "Model",
  "ocr.chooseModel": "Choose a model",
  "ocr.noModels":
    "The server offers no model. Install a vision model in it, then try again.",
  "ocr.failure.ocr_server_not_local":
    "Only a server on this computer can be used. Use an address starting with http://localhost.",
  "ocr.failure.ocr_key_refused":
    "The server refused the API key. Check it and try again.",
  "ocr.failure.ocr_server_unreachable":
    "The server did not answer. Start it, check the address, then try again.",
  // Updates
  "updates.title": "Updates",
  "updates.installed": "Installed version: {version}",
  "updates.atStartup": "Check for updates when the app starts",
  "updates.see": "See the update",
  "updates.check": "Check for updates",
  "updates.checking": "Checking for updates…",
  "updates.upToDate": "You have the latest version.",
  "updates.available": "Version {version} is available.",
  "updates.install": "Download and install",
  "updates.downloading": "Downloading…",
  "updates.downloadingPercent": "Downloading… {percent}%",
  "updates.ready": "The update is installed. Restart the app to use it.",
  "updates.restart": "Restart now",
  "updates.checkFailed":
    "Could not check for updates. Check your internet connection and try again. Your documents can still be processed offline.",
  "updates.installFailed":
    "The update could not be installed. Your current version still works. Try again later, or download the new version from the project's GitHub page.",
  // Conversion page
  "conversion.formatLoadError":
    "Failed to load supported formats. Please restart the app.",
  "conversion.outputSelectError": "Failed to select output folder.",
  "conversion.fileSelectError": "Failed to select files.",
  "conversion.outputRequired":
    "Please select an output folder before converting.",
  "conversion.noSupportedFiles": "No supported files selected for conversion.",
  "conversion.unknownError": "An unexpected error occurred during conversion.",
  "conversion.selectFiles": "Select files",
  "conversion.dragHint": "or drag files here",
  "conversion.supportedFormats": "Supported formats",
  "conversion.selectedFiles": "Selected files",
  "conversion.unsupported": "Unsupported",
  "conversion.requiresOcr": "Requires OCR (set it up in Settings)",
  "conversion.unsupportedWarning":
    "file(s) have unsupported format and will be skipped.",
  "conversion.ocmInfo":
    "file(s) require text recognition (OCR). Set it up in Settings to convert them.",
  "conversion.changeOutput": "Change output folder",
  "conversion.selectOutput": "Select output folder",
  "conversion.outputPath": "Output: ",
  "conversion.outputHelp":
    "Output files will be named originalname.md. If a file already exists, a numbered suffix like originalname (2).md is used automatically.",
  "conversion.convert": "Convert",
  "conversion.converting": "Converting...",
  "conversion.clearSelection": "Clear selection",
  "conversion.progress": "Progress",
  "conversion.queued": "Queued",
  "conversion.running": "Running",
  "conversion.success": "Success",
  "conversion.error": "Error",
  "conversion.processing": "Processing",
  "conversion.successfullyConverted": "Successfully converted",
  "conversion.errorConverting": "Error converting",
  "conversion.errorPrefix": "Error:",
  "conversion.removeFile": "Remove",
  "conversion.closeError": "Close error",
  // Per-file failures reported by the worker, keyed by its error code
  "conversion.failure.input_not_found":
    "This file could not be found. It may have been moved or renamed.",
  "conversion.failure.invalid_output_directory":
    "The output folder is no longer available. Select another folder.",
  "conversion.failure.unsupported_format":
    "This format is not supported. Choose one of the supported formats.",
  "conversion.failure.password_protected":
    "This file is protected by a password. Remove the protection in the original application, save a copy, then retry.",
  "conversion.failure.processing_failed":
    "This file could not be read. It may be damaged or incomplete.",
  "conversion.failure.ocr_required":
    "This image needs text recognition (OCR). Set it up in Settings, then retry.",
  "conversion.failure.ocr_server_not_local":
    "The OCR server is not on this computer. Choose a local server in Settings.",
  "conversion.failure.ocr_server_unreachable":
    "The OCR server did not answer. Start it, then retry.",
  "conversion.failure.ocr_key_refused":
    "The local OCR server refused the API key. Check it in Settings, then retry.",
  "conversion.failure.ocr_model_missing":
    "The OCR model chosen in Settings is no longer on the server. Choose another one.",
  "conversion.failure.ocr_failed":
    "The OCR server could not read this image. Check that the chosen model can read images.",
  "conversion.failure.ocr_engine_missing":
    "The built-in OCR model is not installed. Download it again in Settings.",
  "conversion.failure.ocr_engine_failed":
    "The built-in OCR model could not start. Close other applications to free memory, then try again.",
  "conversion.note.ocr_incomplete":
    "Some images could not be read by the OCR server. Their text may be missing from the Markdown file.",
  "conversion.failure.write_failed":
    "The Markdown file could not be written. Check that you can write to the output folder.",
  // Where a detection is, keyed by the worker's location code. "{detail}" is
  // the part number or the column heading the worker appended to the code.
  "anonymization.location.document": "The whole document",
  "anonymization.location.column": "Column “{detail}”",
  "anonymization.location.column_number": "Column {detail}",
  "anonymization.location.line": "Line {detail}",
  "anonymization.location.document_body": "Document body",
  "anonymization.location.header": "Page header {detail}",
  "anonymization.location.footer": "Page footer {detail}",
  "anonymization.location.footnotes": "Footnotes",
  "anonymization.location.endnotes": "Endnotes",
  "anonymization.location.comments": "Comments",
  "anonymization.location.slide": "Slide {detail}",
  "anonymization.location.slide_notes": "Slide {detail} notes",
  "anonymization.location.slide_layout": "Slide layout {detail}",
  "anonymization.location.slide_master": "Slide master {detail}",
  "anonymization.location.notes_master": "Notes master {detail}",
  "anonymization.location.slide_comments": "Slide comments",
  "anonymization.location.cell_values": "Cell values",
  "anonymization.location.sheet": "Sheet {detail}",
  "anonymization.location.cell_comments": "Cell comments",
  "anonymization.location.sheet_formulas": "Sheet {detail} formulas",
  "anonymization.location.sheet_names": "Sheet names",
  // What was found, keyed by the worker's entity type
  "anonymization.entity.PERSON": "Person name",
  "anonymization.entity.ORGANIZATION": "Organization",
  "anonymization.entity.LOCATION": "Place",
  "anonymization.entity.EMAIL_ADDRESS": "Email address",
  "anonymization.entity.PHONE_NUMBER": "Phone number",
  "anonymization.entity.IBAN_CODE": "Bank account number (IBAN)",
  "anonymization.entity.CREDIT_CARD": "Payment card number",
  "anonymization.entity.FR_NIR": "French social security number",
  "anonymization.entity.DATE_TIME": "Date or time",
  // How sure the detector is, in words, because colour alone says nothing
  "anonymization.confidence.high": "High confidence",
  "anonymization.confidence.medium": "Medium confidence",
  "anonymization.confidence.low": "Low confidence",
  // Anonymization page
  "anonymization.formatLoadError":
    "Failed to load the formats that can be anonymized. Please restart the app.",
  "anonymization.fileSelectError": "Failed to select files.",
  "anonymization.outputSelectError": "Failed to select output folder.",
  "anonymization.outputRequired":
    "Please select an output folder before analyzing.",
  "anonymization.noSupportedFiles": "No file selected can be anonymized.",
  "anonymization.unknownError":
    "An unexpected error occurred during anonymization.",
  "anonymization.selectFiles": "Select files",
  "anonymization.dragHint": "or drag files here",
  "anonymization.supportedFormats": "Formats that can be anonymized",
  "anonymization.selectedFiles": "Selected files",
  "anonymization.unsupported": "Cannot be anonymized",
  "anonymization.pdfNotice":
    "A PDF cannot be rewritten without rebuilding it, which would lose its layout. Convert it to Markdown first, then anonymize the Markdown file.",
  "anonymization.removeFile": "Remove",
  "anonymization.clearSelection": "Clear selection",
  "anonymization.changeOutput": "Change output folder",
  "anonymization.selectOutput": "Select output folder",
  "anonymization.outputPath": "Output: ",
  "anonymization.outputHelp":
    "The copy is named originalname-anonymized and keeps the original format. Your file is never modified, and an existing file is never overwritten: a numbered suffix is added instead.",
  "anonymization.analyze": "Find personal information",
  "anonymization.analyzing": "Reading documents...",
  "anonymization.review": "What was found",
  "anonymization.reviewHelp":
    "Choose what to replace. Nothing is written until you confirm.",
  "anonymization.nothingFound":
    "No personal information was found in these documents.",
  "anonymization.kept": "{count} of {total} selected",
  "anonymization.typeOf": "Type of “{value}”",
  "anonymization.language": "Document language",
  "anonymization.language.fr": "French",
  "anonymization.language.en": "English",
  "anonymization.languageHelp":
    "Names are read in this language. If it is wrong, correct it: the document is read again and your choices are cleared.",
  "anonymization.selectAll": "Select everything",
  "anonymization.clearAll": "Select nothing",
  "anonymization.occurrences": "{count} times in the document",
  "anonymization.columnCells": "whole column, {count} cells",
  "anonymization.lessLikely": "Less likely",
  "anonymization.lessLikelyHelp":
    "One word, opening a line or a heading: often an ordinary word the detector took for a name. Check before ticking.",
  "anonymization.notRewritable": "Shown only",
  "anonymization.notRewritableHelp":
    "This text cannot be rewritten in this format without breaking the document, so it is shown and left as it is.",
  "anonymization.sharedValue":
    "This value is shared: replacing it changes every cell that uses it.",
  "anonymization.operator": "Replace with",
  "anonymization.operator.replace": "A label, such as [PERSON 1]",
  "anonymization.operator.mask": "Characters, such as ●●●●●",
  "anonymization.allowRestore": "Allow restoring this document later",
  "anonymization.restoreLabelsOnly":
    "Only copies with labels can be restored. Characters cannot be turned back into names.",
  "anonymization.password": "Password",
  "anonymization.passwordConfirm": "Confirm the password",
  "anonymization.passwordMismatch": "The two passwords are not the same.",
  "anonymization.passwordWarning":
    "A restore key is saved beside the copy, locked with this password. A forgotten password cannot be recovered: the data could then no longer be restored. Share the copy, never the key.",
  "anonymization.keyFile": "Restore key: {name}",
  "anonymization.keyPath": "Restore key: ",
  "anonymization.confirm": "Create the anonymized copy",
  "anonymization.confirmFile": "Will be written as {name}",
  "anonymization.writing": "Writing the copies...",
  "anonymization.written": "Anonymized copy created",
  "anonymization.notes": "Worth knowing about these documents",
  "anonymization.back": "Back to the file selection",
  "anonymization.errorPrefix": "Error:",
  "anonymization.closeError": "Close error",
  "anonymization.status.queued": "Waiting",
  "anonymization.status.analyzing": "Reading",
  "anonymization.status.success": "Done",
  "anonymization.status.error": "Error",
  // Content the adapters read but do not rewrite, keyed by the worker's note code
  "anonymization.note.markup_code_not_analyzed":
    "Script and style contents in this document were not analyzed.",
  "anonymization.note.xml_attributes_not_analyzed":
    "Values stored inside tags were not analyzed, only the text between them.",
  "anonymization.note.tracked_changes_not_rewritten":
    "This document has tracked changes. Deleted and inserted text is not rewritten, so accepting the revisions later can bring personal information back.",
  "anonymization.note.document_properties_not_rewritten":
    "Document properties, such as the author name, are not rewritten.",
  "anonymization.note.xlsx_shared_strings_reused":
    "This workbook shares text between cells, so one replacement can change several cells at once.",
  // Failures reported by the anonymizer, keyed by its error code
  "anonymization.failure.input_not_found":
    "This file could not be found. It may have been moved or renamed.",
  "anonymization.failure.unsupported_format":
    "This format cannot be anonymized. Choose one of the formats listed above.",
  "anonymization.failure.password_protected":
    "This file is protected by a password. Remove the protection in the original application, save a copy, then retry.",
  "anonymization.failure.invalid_output_directory":
    "The output folder is no longer available. Select another folder.",
  "anonymization.failure.document_changed":
    "This document changed since it was read. Find the personal information again, then retry.",
  "anonymization.failure.not_rewritable":
    "Part of what was selected cannot be rewritten in this format. Nothing was written.",
  "anonymization.failure.invalid_request":
    "This request could not be processed. Start over from the file selection.",
  "anonymization.failure.write_failed":
    "The copy could not be written. Check that you can write to the output folder.",
  // Restauration / Restoration
  "restoration.supportedFormats": "Documents that can be restored",
  "restoration.selectFiles": "Select documents and keys",
  "restoration.dragHint":
    "or drop the anonymized documents and their .restore keys here",
  "restoration.selectedFiles": "Documents to restore",
  "restoration.keyFor": "Restore key: {name}",
  "restoration.chooseKey": "Choose another key for",
  "restoration.selectKey": "Select the restore key",
  "restoration.removeFile": "Remove",
  "restoration.password": "Restore key password",
  "restoration.passwordHelp":
    "The password chosen when the copy was anonymized. It is used for this restore only and is not kept.",
  "restoration.selectOutput": "Select output folder",
  "restoration.changeOutput": "Change output folder",
  "restoration.outputPath": "Saved to:",
  "restoration.outputHelp":
    "The restored copy is written here. The anonymized document is never changed.",
  "restoration.restore": "Restore",
  "restoration.restoring": "Restoring…",
  "restoration.restored": "Restore finished",
  "restoration.restoredCount": "{count} placeholders replaced",
  "restoration.missing":
    "Not found in the document (maybe deleted while editing): {list}",
  "restoration.unknown":
    "Left as they are, the key does not know them (maybe added by an AI): {list}",
  "restoration.errorPrefix": "Error:",
  "restoration.unknownError": "Something went wrong. Try again.",
  "restoration.fileSelectError": "The files could not be selected. Try again.",
  "restoration.outputSelectError":
    "The folder could not be selected. Try again.",
  "restoration.formatLoadError":
    "The supported formats could not be loaded. Restart the application.",
  "restoration.closeError": "Close the error",
  "restoration.back": "Restore other documents",
  "restoration.status.restoring": "Restoring",
  "restoration.status.success": "Restored",
  "restoration.status.error": "Error",
  "restoration.note.placeholders_not_rewritable":
    "Some placeholders sit in places this format does not rewrite, such as formulas. They were left as they are.",
  "restoration.failure.restore_key_not_found":
    "No restore key was found next to this document. Use “Choose another key” to select its .restore file.",
  "restoration.failure.invalid_restore_key":
    "The selected file is not a restore key. Choose the .restore file written with the anonymized copy.",
  "restoration.failure.restore_key_locked":
    "The password is wrong or the restore key is damaged. Check the password and try again.",
  "restoration.failure.not_anonymized":
    "This document contains no placeholders to restore. Only copies anonymized with labels by this application can be restored.",
  "restoration.failure.restore_key_mismatch":
    "This document does not match the restore key: none of its placeholders belong to it. Choose the key written with this copy.",
  "restoration.failure.invalid_output_directory":
    "The output folder is no longer available. Select another folder.",
  "restoration.failure.write_failed":
    "The restored copy could not be written. Check that you can write to the output folder.",
  "restoration.failure.invalid_request":
    "This request could not be processed. Start over from the file selection.",
  "restoration.failure.unsupported_format":
    "This format cannot be restored. Choose one of the formats listed above.",
  "restoration.failure.input_not_found":
    "This file cannot be found. It may have been moved or renamed.",
  // User guide. Blocks are separated by a blank line: "### " starts a
  // subheading, lines starting with "- " or "1. " form a list.
  help: "Help",
  guide: "User guide",
  guideDescription:
    "How to use each tool, and why converting and anonymizing your documents matters before you give them to an AI.",
  "guide.contents": "Contents",
  "guide.start.title": "Getting started",
  "guide.start.body":
    "Pick a tool in the left-hand list. Each tool works the same way:\n\n1. Select your files, or drag them onto the window. You can select one file or many at once.\n2. Choose the folder where the results will be written.\n3. Start the processing and follow its progress, file by file.\n\nEverything happens on this computer: your documents are never sent anywhere. The app works without an internet connection. Your original files are never modified.",
  "guide.convert.title": "Convert to Markdown",
  "guide.convert.body":
    "Turns a document into a Markdown file: plain text that keeps the titles, lists and tables. It is the best format to give to an AI assistant.\n\n- Formats: Word (.docx), Excel (.xlsx, .xls), PowerPoint (.pptx), PDF, web pages (.html), text (.txt, .md), CSV, JSON, EPUB, Jupyter notebooks (.ipynb) and ZIP archives. The full list is shown on the page.\n- Images (.png, .jpg) need text recognition (OCR): see the next section.\n- OpenDocument files (.odt, .ods, .odp) are not supported. Save them in Word, Excel or PowerPoint format first.\n- A file protected by a password cannot be read. Remove the protection in the original application, save a copy, then try again.\n\nEach result is named like the original, with .md at the end. If that file already exists, a number is added, as in report (2).md: nothing is ever overwritten.",
  "guide.ocr.title": "Read images and scans (OCR)",
  "guide.ocr.body":
    "Text recognition (OCR) reads the text in images and scanned pages. It is off by default. It needs a vision model running on this computer.\n\nThe simplest way is the built-in model:\n\n1. In Settings, under Text recognition, choose “Built-in model (download once)”.\n2. Read the download size and the minimum requirements, then click “Download the model”. You can cancel at any time.\n3. When the model is ready, text recognition works offline. “Remove the model” frees the disk space.\n\nYou can use your own vision server instead, in a free application such as Ollama or LM Studio:\n\n1. Install Ollama or LM Studio, then download a vision model in it.\n2. In Settings, under Text recognition, choose “Vision server on this computer”.\n3. Check the server address: http://localhost:11434/v1 for Ollama, http://localhost:1234/v1 for LM Studio.\n4. Click “Find models”, then choose the model.\n\nOnce OCR is on, you can convert images, and the images inside PDF, Word, PowerPoint and Excel files are read too. Only a server on this computer is accepted, so your documents never leave it. Enter an API key only if your server asks for one.",
  "guide.anonymize.title": "Anonymize documents",
  "guide.anonymize.body":
    "Finds personal information (names, email addresses, phone numbers, bank details, social security numbers…) and creates a copy where it is replaced. Supported formats: Word (.docx), Excel (.xlsx), PowerPoint (.pptx), text, Markdown, CSV and TSV, JSON, XML and HTML. For a PDF, convert it to Markdown first, then anonymize the Markdown file.\n\n1. Select the files and the output folder.\n2. Click “Find personal information”.\n3. Review what was found. Nothing is ticked at first: tick what must be replaced. If the document language is wrong, correct it. If a type is wrong (a place read as a name), change it in its menu.\n4. Choose how to replace: a label such as [PERSON 1] (recommended: the text stays readable) or characters such as ●●●●●.\n5. If you will need the original information back later, tick “Allow restoring this document later” and choose a password.\n6. Click “Create the anonymized copy”.\n\n- The copy is named like the original with -anonymized at the end. Your file is never modified.\n- Detection is automatic and can miss things or make mistakes: always read the list. The “Less likely” group holds single words that are often ordinary words.\n- Lines marked “Shown only” cannot be rewritten (tracked changes, document properties…). Remove them in the original application if needed.",
  "guide.restore.title": "Restore an anonymized document",
  "guide.restore.body":
    "When you allowed restoring, a .restore key is written next to the anonymized copy. It is encrypted with your password. With both, you can put the original information back, for example in the answer an AI wrote from the anonymized copy.\n\n1. Open “Restore anonymized documents”.\n2. Select the documents and their .restore keys.\n3. Enter the password, choose the output folder, then click “Restore”.\n\n- Share the anonymized copy, never its key: the key and the password give the information back.\n- The password cannot be recovered. Without it, the key is useless.\n- Only labels such as [PERSON 1] can be restored. Characters such as ●●●●● cannot.\n- When you send the copy to an AI, add to your request: “Keep the labels in square brackets, such as [PERSON 1], exactly as they are: do not translate or change them.”\n- A label whose case or language the AI changed, such as [Personne 1], is still restored. A label the key does not know is left as it is and listed after the restore.",
  "guide.settings.title": "Settings and updates",
  "guide.settings.body":
    "Open Settings at the top right.\n\n- Language: System, English or French. System follows your computer.\n- Appearance: System, Light or Dark.\n- Text recognition: see “Read images and scans (OCR)”.\n- Updates: when it starts, the app checks whether a new version exists and tells you at the top of the window. It downloads nothing on its own: you choose when to install. Untick “Check for updates when the app starts” to check only with the “Check for updates” button. Updates are signed.",
  "guide.whyMarkdown.title": "Why convert to Markdown",
  "guide.whyMarkdown.body":
    "An AI does not read a file the way you see it. It reads text cut into small pieces called tokens. Each token counts: against the size limit of the conversation, against your quota or bill, and against the energy used.\n\n- A Word, PDF or PowerPoint file holds much more than its text: layout, styles, fonts and hidden data. Sent as is, this adds noise, or the AI tool converts it itself, with no control over the result.\n- Markdown keeps only the text and its structure (titles, lists, tables), written with a few characters such as # or -. The creators of MarkItDown, the converter used here, note that mainstream AI models “natively speak Markdown” and that its conventions are “highly token-efficient”.\n- Fewer tokens leaves more room for your questions and for longer documents, and costs less.\n- You can open the Markdown file and check exactly what the AI will receive. It is also the right moment to anonymize it.",
  "guide.whyAnonymize.title": "Why anonymize before using an AI",
  "guide.whyAnonymize.body":
    "Sending a document to an online AI service means sending everything in it to another company: names, addresses, contracts, health or salary details. Anonymizing first means that the service only receives what it needs.\n\n### What the GDPR says\n\n- Personal data is any information about an identifiable person. Pasting it into an online AI is processing under the GDPR: it needs a lawful basis (article 6), and you must use only the data necessary for the purpose (data minimisation, article 5).\n- The AI provider then becomes a recipient of the data, often a processor that needs a contract (article 28), and the people concerned must be informed.\n- If the provider is outside the European Union, the transfer must follow the rules of chapter V (articles 44 to 49).\n- A leak of this data may have to be reported to the supervisory authority within 72 hours (article 33). Fines can reach 20 million euros or 4% of worldwide turnover (article 83).\n\n### Anonymized or pseudonymized?\n\n- A copy you can restore (labels and a .restore key) is pseudonymized, not anonymized (GDPR article 4(5)). Under recital 26, it is still personal data: the GDPR still applies, but the risk is much lower because the provider does not have the key.\n- A copy without a key, with the information masked, comes closer to anonymization. It only leaves the GDPR if nobody can reasonably identify the people anymore, including from the context (a job title, a rare event, a small team).\n- Detection is automatic: check the review list and reread the copy before sending it.\n\n### Sovereignty\n\n- Many AI services are run by American companies. Under the CLOUD Act (2018), American authorities can require these companies to hand over data they control, even when it is stored in Europe.\n- FISA section 702 allows American intelligence services to require these providers to give access to the communications of people who are not American.\n- Hosting in Europe does not remove these laws when the provider is American. Data that has been anonymized on your computer exposes neither you nor the people named in your documents.\n\n### What happens if you do not anonymize\n\n- Personal information about clients, patients, employees or candidates leaves your control for good: you cannot know how long it is kept or whether it is used to train models.\n- Your organization may be in breach of the GDPR, of a confidentiality clause or of professional secrecy.\n- The trust of the people concerned is at stake if the data leaks.",
  "guide.disclaimer":
    "This guide explains general principles. It is not legal advice. For your own situation, ask your data protection officer (DPO) or a lawyer.",
};
