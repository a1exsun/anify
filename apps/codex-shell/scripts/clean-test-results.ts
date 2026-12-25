import { rmSync } from "node:fs";

for (const dir of ["test-results", "coverage"]) {
  rmSync(dir, { recursive: true, force: true });
}
