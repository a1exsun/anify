// Builds release/, the folder that `firebase deploy` uploads. Google's build cannot install a pnpm workspace, so the folder
// carries its own package.json and lock file, with the versions of the lock file of this repository.
import { execFileSync } from "node:child_process";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** The pnpm that Google's build installs with, taken from `engines.pnpm`. */
const BUILD_PNPM = "10.28.1";
const app = fileURLToPath(new URL("..", import.meta.url));
const release = `${app}release`;

function run(command: string, args: string[], cwd = app) {
  execFileSync(command, args, { cwd, stdio: "inherit" });
}

for (const folder of ["lib", "release"]) rmSync(app + folder, { force: true, recursive: true });

run("node_modules/.bin/tsc", ["-p", "tsconfig.build.json"]);
run("corepack", ["pnpm", "--config.inject-workspace-packages=true", "--filter", "anify-billing", "--prod", "deploy", release]);

// `pnpm deploy` writes versions with peer suffixes, which are not valid ranges, and lists development packages it did not lock.
const { dependencies, main, name, type } = JSON.parse(readFileSync(`${app}package.json`, "utf8")) as Record<string, unknown>;
const manifest = {
  name,
  private: true,
  type,
  main,
  engines: { node: "22", pnpm: BUILD_PNPM },
  dependencies,
  pnpm: { onlyBuiltDependencies: ["protobufjs"] },
};
const lock = readFileSync(`${release}/pnpm-lock.yaml`, "utf8")
  .replace(/^ {4}devDependencies:\n(?: {6}.*\n)+/m, "")
  .replace(/^( {8}specifier: [^(\n]+)\(.*$/gm, "$1");

writeFileSync(`${release}/package.json`, `${JSON.stringify(manifest, null, 2)}\n`);
writeFileSync(`${release}/pnpm-lock.yaml`, lock);

// The same installation as in Google's build. `firebase deploy` also needs it to read the functions.
rmSync(`${release}/node_modules`, { force: true, recursive: true });
run("corepack", [`pnpm@${BUILD_PNPM}`, "install", "--prod", "--frozen-lockfile", "--ignore-scripts", "--ignore-workspace"], release);
console.log("Functions in release/:", Object.keys(await import(`${release}/lib/index.js`)).join(", "));
