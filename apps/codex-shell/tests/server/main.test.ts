import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  close: vi.fn<() => Promise<void>>(),
  createServer: vi.fn(),
  listen: vi.fn<() => Promise<void>>(),
  config: { host: "0.0.0.0", port: 28787 } as Record<string, unknown>,
  startOiyAdapter: vi.fn(),
}));

vi.mock("../../src/server/oiyAdapter.js", () => ({ startOiyAdapter: mocks.startOiyAdapter }));

vi.mock("../../src/server/config.js", () => ({
  serverConfigFromEnv: () => ({ ...mocks.config }),
}));

vi.mock("../../src/server/createServer.js", () => ({
  createServer: mocks.createServer,
}));

describe("container server shutdown", () => {
  const listeners = new Map<NodeJS.Signals, () => void>();

  beforeEach(() => {
    vi.resetModules();
    listeners.clear();
    mocks.close.mockReset().mockResolvedValue();
    mocks.listen.mockReset().mockResolvedValue();
    mocks.createServer.mockReset().mockReturnValue({
      close: mocks.close,
      listen: mocks.listen,
    });
    vi.spyOn(process, "once").mockImplementation(((event: string, listener: () => void) => {
      if (event === "SIGTERM" || event === "SIGINT") {
        listeners.set(event, listener);
      }
      return process;
    }) as typeof process.once);
    vi.spyOn(process, "exit").mockImplementation((() => undefined) as never);
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("closes once and exits successfully on the first termination signal", async () => {
    await import("../../src/server/main.js");

    expect(mocks.listen).toHaveBeenCalledWith({ host: "0.0.0.0", port: 28787 });
    expect(listeners.has("SIGTERM")).toBe(true);
    expect(listeners.has("SIGINT")).toBe(true);

    listeners.get("SIGTERM")?.();
    listeners.get("SIGINT")?.();

    await vi.waitFor(() => expect(process.exit).toHaveBeenCalledWith(0));
    expect(mocks.close).toHaveBeenCalledTimes(1);
    expect(console.log).toHaveBeenCalledWith(JSON.stringify({
      code: "CODEX_SHELL_CONTAINER_STOPPING",
      signal: "SIGTERM",
    }));
  });

  it("starts the Oiy adapter only for Preview", async () => {
    await import("../../src/server/main.js");
    expect(mocks.startOiyAdapter).not.toHaveBeenCalled();

    vi.resetModules();
    const provider = { modelProviderName: "Oiy", modelProviderBaseUrl: "http://127.0.0.1:1", modelProviderApiKey: "loopback" };
    mocks.startOiyAdapter.mockResolvedValue({ provider });
    mocks.config.modelGateway = { model: "gateway-model" };
    await import("../../src/server/main.js");
    delete mocks.config.modelGateway;
    expect(mocks.createServer).toHaveBeenLastCalledWith({ config: expect.objectContaining({ oiyAdapter: provider }), turns: expect.anything() });
  });

  it("exits unsuccessfully when graceful shutdown fails", async () => {
    mocks.close.mockRejectedValueOnce(new Error("close failed"));
    await import("../../src/server/main.js");

    listeners.get("SIGINT")?.();

    await vi.waitFor(() => expect(process.exit).toHaveBeenCalledWith(1));
    expect(console.error).toHaveBeenCalledWith(JSON.stringify({
      code: "CODEX_SHELL_CONTAINER_STOP_FAILED",
      signal: "SIGINT",
      message: "close failed",
    }));
  });
});
