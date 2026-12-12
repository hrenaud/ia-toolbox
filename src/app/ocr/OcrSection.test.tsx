import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { en } from "../locales/en";
import { fr } from "../locales/fr";
import { OcrSection } from "./OcrSection";
import { stopClient } from "../worker/sharedClient";
import {
  installOcrEngine,
  listOcrModels,
  ocrEngineStatus,
  removeOcrEngine,
} from "./ocrApi";

vi.mock("./ocrApi", () => ({
  listOcrModels: vi.fn(),
  ocrEngineStatus: vi.fn(),
  installOcrEngine: vi.fn(),
  removeOcrEngine: vi.fn(),
}));
vi.mock("../worker/sharedClient", () => ({ stopClient: vi.fn() }));

const NOT_INSTALLED = {
  available: true,
  installed: false,
  downloadBytes: 1_452_119_042,
};
const INSTALLED = { ...NOT_INSTALLED, installed: true };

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

async function chooseBuiltIn(t = en) {
  const user = userEvent.setup();
  render(<OcrSection t={t} ocr={null} onChange={onChangeSpy} />);
  await user.selectOptions(
    screen.getByRole("combobox", { name: t["ocr.mode"] }),
    "embedded",
  );
  return user;
}
const onChangeSpy = vi.fn();

it("shows the download size and requirements before downloading", async () => {
  onChangeSpy.mockReset();
  vi.mocked(ocrEngineStatus).mockResolvedValue(NOT_INSTALLED);
  await chooseBuiltIn();

  expect(await screen.findByText(/1\.5 GB/)).toBeInTheDocument();
  expect(screen.getByText(/RAM/)).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: /download the model/i }),
  ).toBeEnabled();
  expect(installOcrEngine).not.toHaveBeenCalled();
  expect(onChangeSpy).toHaveBeenLastCalledWith(null);
});

it("downloads with visible progress, then uses the built-in engine", async () => {
  onChangeSpy.mockReset();
  vi.mocked(ocrEngineStatus).mockResolvedValue(NOT_INSTALLED);
  let progress: (percent: number) => void = () => undefined;
  let finish: (status: typeof INSTALLED) => void = () => undefined;
  vi.mocked(installOcrEngine).mockImplementation((onProgress) => {
    progress = onProgress;
    return new Promise((resolve) => (finish = resolve));
  });
  const user = await chooseBuiltIn();

  await user.click(
    await screen.findByRole("button", { name: /download the model/i }),
  );
  act(() => progress(40));

  expect(screen.getByRole("progressbar")).toHaveAttribute("value", "40");
  expect(screen.getByText(/40\s?%/)).toBeInTheDocument();
  await act(async () => finish(INSTALLED));
  expect(onChangeSpy).toHaveBeenLastCalledWith({ embedded: true });
  expect(screen.getByText(/ready/i)).toBeInTheDocument();
  expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
});

it("cancelling stops the download", async () => {
  onChangeSpy.mockReset();
  vi.mocked(ocrEngineStatus).mockResolvedValue(NOT_INSTALLED);
  let fail: (error: unknown) => void = () => undefined;
  vi.mocked(installOcrEngine).mockReturnValue(
    new Promise((_, reject) => (fail = reject)),
  );
  vi.mocked(stopClient).mockImplementation(async () => {
    fail({ code: "worker_stopped" });
  });
  const user = await chooseBuiltIn();

  await user.click(
    await screen.findByRole("button", { name: /download the model/i }),
  );
  await user.click(screen.getByRole("button", { name: /cancel/i }));

  expect(stopClient).toHaveBeenCalled();
  expect(await screen.findByText(/cancelled/i)).toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: /download the model/i }),
  ).toBeEnabled();
});

it("uses an installed engine at once and can remove it", async () => {
  onChangeSpy.mockReset();
  vi.mocked(ocrEngineStatus).mockResolvedValue(INSTALLED);
  vi.mocked(removeOcrEngine).mockResolvedValue(NOT_INSTALLED);
  const user = await chooseBuiltIn();

  await screen.findByText(/ready/i);
  expect(onChangeSpy).toHaveBeenLastCalledWith({ embedded: true });
  await user.click(screen.getByRole("button", { name: /remove/i }));

  expect(removeOcrEngine).toHaveBeenCalled();
  expect(onChangeSpy).toHaveBeenLastCalledWith(null);
  expect(
    await screen.findByRole("button", { name: /download the model/i }),
  ).toBeInTheDocument();
});

it("explains, in French, a download that ran out of disk space", async () => {
  onChangeSpy.mockReset();
  vi.mocked(ocrEngineStatus).mockResolvedValue(NOT_INSTALLED);
  vi.mocked(installOcrEngine).mockRejectedValue({ code: "ocr_disk_full" });
  const user = await chooseBuiltIn(fr);

  await user.click(
    await screen.findByRole("button", { name: /télécharger le modèle/i }),
  );

  expect(await screen.findByRole("alert")).toHaveTextContent(/espace disque/i);
});

it("says when this computer cannot run the built-in engine", async () => {
  onChangeSpy.mockReset();
  vi.mocked(ocrEngineStatus).mockResolvedValue({
    available: false,
    installed: false,
    downloadBytes: 0,
  });
  await chooseBuiltIn();

  expect(await screen.findByText(/not available/i)).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: /download the model/i }),
  ).not.toBeInTheDocument();
});

it("shows a saved built-in engine as chosen", async () => {
  vi.mocked(ocrEngineStatus).mockResolvedValue(INSTALLED);
  render(<OcrSection t={en} ocr={{ embedded: true }} onChange={vi.fn()} />);

  expect(screen.getByRole("combobox", { name: en["ocr.mode"] })).toHaveValue(
    "embedded",
  );
  expect(await screen.findByText(/ready/i)).toBeInTheDocument();
});
