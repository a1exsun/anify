import { hasOiyGateway, oiyGateway } from "../shared/oiyGateway.js";
import { isPreview, previewKey, type WorkerEnv } from "./env.js";

/** The only outbound handler, registered for the one configured gateway host. */
export function modelEgress(env: WorkerEnv): Record<string, typeof oiyEgress> {
  return isPreview(env) && hasOiyGateway(env) ? { [oiyGateway(env).host]: oiyEgress } : {};
}

export async function oiyEgress(request: Request, env: WorkerEnv): Promise<Response> {
  if (!isPreview(env)) return new Response("Forbidden", { status: 403 });
  const { endpoint, model } = oiyGateway(env);
  if (request.method !== "POST" || request.url !== endpoint) return new Response("Forbidden", { status: 403 });
  const payload = await request.json<{ model?: unknown; stream?: unknown }>().catch(() => null);
  if (payload?.model !== model || payload.stream !== true) return new Response("Forbidden", { status: 403 });
  const upstream = await fetch(endpoint, {
    method: "POST",
    headers: { authorization: `Bearer ${previewKey(env)}`, "content-type": "application/json", accept: "text/event-stream" },
    body: JSON.stringify(payload),
    redirect: "manual",
  });
  if (!upstream.ok || !upstream.headers.get("content-type")?.startsWith("text/event-stream")) {
    await upstream.body?.cancel();
    return new Response("Provider stream unavailable", { status: upstream.status >= 400 ? upstream.status : 502 });
  }
  return new Response(upstream.body, {
    status: upstream.status,
    headers: { "content-type": upstream.headers.get("content-type") ?? "application/octet-stream" },
  });
}
