import scenarios from "../scenarios.json";

const scenarioIds = new Set(scenarios.map((scenario) => scenario.id));

export async function annotateScenario(id: string): Promise<void> {
  if (!scenarioIds.has(id)) {
    throw new Error(`Unknown scenario id: ${id}`);
  }
}
