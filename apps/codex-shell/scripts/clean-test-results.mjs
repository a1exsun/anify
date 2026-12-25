#!/usr/bin/env node
import { rmSync } from "node:fs";

for (const dir of ["test-results", "allure-results", "allure-report", "coverage"]) {
  rmSync(dir, { recursive: true, force: true });
}
