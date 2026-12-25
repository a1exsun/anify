type TestWorkerHandler = {
  fetch: (
    request: Request,
    env: Record<string, unknown>,
    ctx: ExecutionContext,
  ) => Response | Promise<Response>;
};

function createExecutionContext(): ExecutionContext {
  return {
    waitUntil: () => undefined,
    passThroughOnException: () => undefined,
  } as ExecutionContext;
}

export function requestWorker(
  handler: TestWorkerHandler,
  path: string,
  init: RequestInit,
  env: Record<string, unknown>,
): Promise<Response> {
  const url = path.startsWith('http') ? path : `https://unit.test${path}`;
  return Promise.resolve(handler.fetch(new Request(url, init), env, createExecutionContext()));
}
