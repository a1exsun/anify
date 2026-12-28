import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { prepareCodexHome } from "./codexHome.ts";

// The server refuses port 0, so this makes it listen there all the same and say which port the system gave it.
// A port that is looked up and freed first can be taken by another process before the server listens.
// The server also ends with the process that started it, however that one ends. Codex ends with the server.
// A request to the model of the player goes to `phoneUrl`, because this machine has no container network that knows its host.
const preload = (phoneUrl: string) => `data:text/javascript,${encodeURIComponent(`
  import { Server } from "node:net";
  const { listen } = Server.prototype;
  Server.prototype.listen = function ({ host }) {
    return listen.call(this, { host, port: 0 }, () => process.send(this.address().port));
  };
  process.on("disconnect", () => process.exit());
  const { fetch } = globalThis;
  globalThis.fetch = (url, init) => fetch(typeof url === "string" ? url.replace(/^http:\\/\\/phone\\.model\\//u, () => ${JSON.stringify(phoneUrl)}) : url, init);
`)}`;

/** The server of the container as a process of this machine, which keeps everything it writes in `home`. */
export async function startServerProcess({ home, engineMcpUrl, internalToken, phoneUrl = "http://phone.model/" }: { home: string; engineMcpUrl: string; internalToken: string; phoneUrl?: string }) {
  await mkdir(home, { recursive: true });
  await prepareCodexHome(home);
  const child = spawn(process.execPath, ["--import", preload(phoneUrl), "--import", import.meta.resolve("tsx"), fileURLToPath(new URL("../../src/server/main.ts", import.meta.url))], {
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
