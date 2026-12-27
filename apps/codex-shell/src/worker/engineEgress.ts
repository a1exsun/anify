import { PERSONAS_PATH, PROMPTS_PATH } from "../shared/enginePaths.js";
import { requiredEngineHost, type WorkerEnv } from "./env.js";

/** Answers the Container's requests for the published prompts and personas through the binding. All others go on to Engine unchanged. */
export function engineEgress(env: WorkerEnv): Record<string, (request: Request, env: WorkerEnv) => Promise<Response>> {
  return {
    [requiredEngineHost(env.ANIFY_ENGINE_MCP_URL)]: (request, { ENGINE_PROMPTS }) => {
      const { pathname } = new URL(request.url);
      return pathname === PROMPTS_PATH || pathname.startsWith(PERSONAS_PATH) ? ENGINE_PROMPTS.fetch(request) : fetch(request);
    },
  };
}
