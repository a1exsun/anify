import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { prepareCodexHome } from "./codexHome.ts";

// The server refuses port 0, so this makes it listen there all the same and say which port the system gave it.
// A port that is looked up and freed first can be taken by another process before the server listens.
// The server also ends with the process that started it, however that one ends. Codex ends with the server.
const PRELOAD = `data:text/javascript,${encodeURIComponent(`
  import { Server } from "node:net";
  const { listen } = Server.prototype;
  Server.prototype.listen = function ({ host }) {
    return listen.call(this, { host, port: 0 }, () => process.send(this.address().port));
  };
  process.on("disconnect", () => process.exit());
`)}`;

/** The server of the container as a process of this machine, which keeps everything it writes in `home`. */
export async function startServerProcess({ home, engineMcpUrl, internalToken }: { home: string; engineMcpUrl: string; internalToken: string }) {
  await mkdir(home, { recursive: true });
  await prepareCodexHome(home);
  const child = spawn(process.execPath, ["--import", PRELOAD, "--import", import.meta.resolve("tsx"), fileURLToPath(new URL("../../src/server/main.ts", import.meta.url))], {
    // The leader of its own process group, as in the container. Ctrl+C in a terminal then reaches only the process that started it.
    detached: true,
    stdio: ["ignore", "inherit", "inherit", "ipc"],
    env: {
      PATH: process.env.PATH, HOME: home, HOST: "127.0.0.1", ANIFY_CODEX_HOME: home,
      ANIFY_CODEX_SHELL_INTERNAL_TOKEN: internalToken, ANIFY_ENGINE_MCP_URL: engineMcpUrl,
    },
  });
  const exited = once(child, "exit");
  const port = await Promise.race([
    once(child, "message").then(([port]) => port as number),
    exited.then(([code]) => { throw new Error(`The Shell server ended with code ${code} before it listened.`); }),
  ]);
  return { child, exited, port };
}

export const withDescendants = (pid: number): number[] =>
  [pid, ...spawnSync("pgrep", ["-P", String(pid)], { encoding: "utf8" }).stdout.split("\n").filter(Boolean).flatMap((child) => withDescendants(Number(child)))];
