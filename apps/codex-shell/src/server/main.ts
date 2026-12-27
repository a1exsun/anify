import { createServer } from "./createServer.js";
import { serverConfigFromEnv } from "./config.js";
import { TurnDrain } from "./turnDrain.js";

const config = serverConfigFromEnv();
if (config.modelGateway) {
  const { startGatewayAdapter } = await import("./gatewayAdapter.js");
  config.gatewayAdapter = (await startGatewayAdapter({ runTimeoutMs: config.runTimeoutMs, gateway: config.modelGateway })).provider;
}
const turns = new TurnDrain();
const server = createServer({ config, turns });
let shutdownStarted = false;

for (const signal of ["SIGTERM", "SIGINT"] as const) {
  // Not `once`: without a listener, a second signal would end the process in the middle of a turn.
  process.on(signal, () => {
    if (shutdownStarted) return;
    shutdownStarted = true;
    console.log(JSON.stringify({ code: "CODEX_SHELL_CONTAINER_STOPPING", signal }));
    void turns.drained().then(() => server.close()).then(
      () => process.exit(0),
      (error: unknown) => {
        console.error(JSON.stringify({
          code: "CODEX_SHELL_CONTAINER_STOP_FAILED",
          signal,
          message: error instanceof Error ? error.message : String(error),
        }));
        process.exit(1);
      },
    );
  });
}

await server.listen({ host: config.host, port: config.port });
