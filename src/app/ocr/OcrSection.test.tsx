import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { en } from "../locales/en";
import { fr } from "../locales/fr";
import { OcrSection } from "./OcrSection";
import { listOcrModels } from "./ocrApi";

vi.mock("./ocrApi", () => ({ listOcrModels: vi.fn() }));

it("is off by default and offers no server fields", () => {
  render(<OcrSection t={en} ocr={null} onChange={vi.fn()} />);

  expect(
    screen.getByRole("combobox", { name: /text recognition/i }),
  ).toHaveValue("off");
  expect(screen.queryByLabelText(/server address/i)).not.toBeInTheDocument();
});

it("saves the server and the model the user picks", async () => {
  vi.mocked(listOcrModels).mockResolvedValue(["llava", "qwen2.5vl"]);
  const onChange = vi.fn();
  const user = userEvent.setup();
  render(<OcrSection t={en} ocr={null} onChange={onChange} />);

  await user.selectOptions(
    screen.getByRole("combobox", { name: /text recognition/i }),
    "local",
  );
  const address = screen.getByLabelText(/server address/i);
  await user.clear(address);
  await user.type(address, "http://localhost:1234/v1");
  await user.click(screen.getByRole("button", { name: /find models/i }));
  await user.selectOptions(
    await screen.findByLabelText(/^model/i),
    "qwen2.5vl",
  );

  expect(listOcrModels).toHaveBeenCalledWith(
    "http://localhost:1234/v1",
    undefined,
  );
  expect(onChange).toHaveBeenLastCalledWith({
    serverUrl: "http://localhost:1234/v1",
    model: "qwen2.5vl",
  });
});

it("shows the saved choice", () => {
  render(
    <OcrSection
      t={en}
      ocr={{ serverUrl: "http://localhost:11434/v1", model: "llava" }}
      onChange={vi.fn()}
    />,
  );

  expect(screen.getByLabelText(/server address/i)).toHaveValue(
    "http://localhost:11434/v1",
  );
  expect(screen.getByLabelText(/^model/i)).toHaveValue("llava");
});

it("turning OCR off forgets the server", async () => {
  const onChange = vi.fn();
  const user = userEvent.setup();
  render(
    <OcrSection
      t={en}
      ocr={{ serverUrl: "http://localhost:11434/v1", model: "llava" }}
      onChange={onChange}
    />,
  );

  await user.selectOptions(
    screen.getByRole("combobox", { name: /text recognition/i }),
    "off",
  );

  expect(onChange).toHaveBeenLastCalledWith(null);
});

it("explains an unreachable server in words", async () => {
  vi.mocked(listOcrModels).mockRejectedValue({
    code: "ocr_server_unreachable",
  });
  const user = userEvent.setup();
  render(<OcrSection t={en} ocr={null} onChange={vi.fn()} />);

  await user.selectOptions(
    screen.getByRole("combobox", { name: /text recognition/i }),
    "local",
  );
  await user.click(screen.getByRole("button", { name: /find models/i }));

  expect(await screen.findByRole("alert")).toHaveTextContent(/start/i);
});

it("explains, in French, that the server must be on this computer", async () => {
  vi.mocked(listOcrModels).mockRejectedValue({ code: "ocr_server_not_local" });
  const user = userEvent.setup();
  render(<OcrSection t={fr} ocr={null} onChange={vi.fn()} />);

  await user.selectOptions(
    screen.getByRole("combobox", { name: /reconnaissance de texte/i }),
    "local",
  );
  await user.click(screen.getByRole("button", { name: /chercher/i }));

  expect(await screen.findByRole("alert")).toHaveTextContent(/cet ordinateur/i);
});

it("says so when the server has no model", async () => {
  vi.mocked(listOcrModels).mockResolvedValue([]);
  const user = userEvent.setup();
  render(<OcrSection t={en} ocr={null} onChange={vi.fn()} />);

  await user.selectOptions(
    screen.getByRole("combobox", { name: /text recognition/i }),
    "local",
  );
  await user.click(screen.getByRole("button", { name: /find models/i }));

  expect(await screen.findByRole("alert")).toHaveTextContent(/no model/i);
});

it("sends an API key to servers that ask for one", async () => {
  vi.mocked(listOcrModels).mockResolvedValue(["llava"]);
  const onChange = vi.fn();
  const user = userEvent.setup();
  render(<OcrSection t={en} ocr={null} onChange={onChange} />);

  await user.selectOptions(
    screen.getByRole("combobox", { name: /text recognition/i }),
    "local",
  );
  const key = screen.getByLabelText(/api key/i);
  expect(key).toHaveAttribute("type", "password");
  await user.type(key, "secret-key");
  await user.click(screen.getByRole("button", { name: /find models/i }));
  await user.selectOptions(await screen.findByLabelText(/^model/i), "llava");

  expect(listOcrModels).toHaveBeenLastCalledWith(
    "http://localhost:11434/v1",
    "secret-key",
  );
  expect(onChange).toHaveBeenLastCalledWith({
    serverUrl: "http://localhost:11434/v1",
    model: "llava",
    apiKey: "secret-key",
  });
});

it("says when the server refuses the API key", async () => {
  vi.mocked(listOcrModels).mockRejectedValue({ code: "ocr_key_refused" });
  const user = userEvent.setup();
  render(<OcrSection t={fr} ocr={null} onChange={vi.fn()} />);

  await user.selectOptions(
    screen.getByRole("combobox", { name: /reconnaissance/i }),
    "local",
  );
  await user.click(screen.getByRole("button", { name: /modèles/i }));

  expect(await screen.findByRole("alert")).toHaveTextContent(/clé d'API/i);
});
