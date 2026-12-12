import { beforeEach, expect, it, vi } from "vitest";
import { getClient } from "../../app/worker/sharedClient";
import { startConversion } from "./conversionApi";

vi.mock("../../app/worker/sharedClient", () => ({ getClient: vi.fn() }));

const request = vi.fn();

beforeEach(() => {
  request.mockReset().mockResolvedValue({
    id: "1",
    event: "result",
    status: "success",
    output_path: "/out/scan.md",
  });
  vi.mocked(getClient).mockResolvedValue({ request } as never);
});

it("asks the worker for the built-in engine", async () => {
  await startConversion(["/scan.png"], "/out", vi.fn(), { embedded: true });

  expect(request.mock.calls[0][0].ocr).toEqual({ embedded: true });
});

it("sends a vision server as its address and model", async () => {
  await startConversion(["/scan.png"], "/out", vi.fn(), {
    serverUrl: "http://localhost:11434/v1",
    model: "llava",
  });

  expect(request.mock.calls[0][0].ocr).toEqual({
    server_url: "http://localhost:11434/v1",
    model: "llava",
    api_key: undefined,
  });
});
