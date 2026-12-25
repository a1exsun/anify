import * as allure from "allure-js-commons";
import scenarios from "../scenarios.json";

type Scenario = {
  id: string;
  layer: string;
  feature: string;
  title: string;
  required: boolean;
};

const scenarioById = new Map((scenarios as Scenario[]).map((scenario) => [scenario.id, scenario]));

export async function annotateScenario(id: string): Promise<void> {
  const scenario = scenarioById.get(id);
  if (!scenario) {
    throw new Error(`Unknown scenario id: ${id}`);
  }
  if (process.env.ALLURE_ENABLED !== "1") {
    return;
  }

  await allure.epic("codex-shell");
  await allure.feature(`${scenario.layer}/${scenario.feature}`);
  await allure.story(id);
  await allure.tags(scenario.layer, scenario.feature, id);
  await allure.parameter("scenarioId", id);
  await allure.description(scenario.title);
}
