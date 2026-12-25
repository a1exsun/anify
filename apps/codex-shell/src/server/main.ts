import { createServer } from "./createServer.js";
import { serverConfigFromEnv } from "./config.js";

const config = serverConfigFromEnv();
if (config.modelGateway) {
  const { startOiyAdapter } = await import("./oiyAdapter.js");
  config.oiyAdapter = (await startOiyAdapter({ runTimeoutMs: config.runTimeoutMs, gateway: config.modelGateway })).provider;
}
const server = createServer({ config });
let shutdownStarted = false;

for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.once(signal, () => {
    if (shutdownStarted) return;
    shutdownStarted = true;
    console.log(JSON.stringify({ code: "CODEX_SHELL_CONTAINER_STOPPING", signal }));
    void server.close().then(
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
