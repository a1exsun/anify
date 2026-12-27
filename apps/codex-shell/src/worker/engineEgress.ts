import { PROMPTS_PATH } from "../shared/promptsPath.js";
import { requiredEngineHost, type WorkerEnv } from "./env.js";

/** Answers the Container's request for the published prompts through the binding. All others go on to Engine unchanged. */
export function engineEgress(env: WorkerEnv): Record<string, (request: Request, env: WorkerEnv) => Promise<Response>> {
  return {
    [requiredEngineHost(env.ANIFY_ENGINE_MCP_URL)]: (request, { ENGINE_PROMPTS }) =>
      new URL(request.url).pathname === PROMPTS_PATH ? ENGINE_PROMPTS.fetch(request) : fetch(request),
  };
}
