import type { PublicRunEvent } from "./types.js";

export function formatSseEvent(seq: number, event: PublicRunEvent): string {
  return [
    `id: ${seq}`,
    `event: ${event.type}`,
    `data: ${JSON.stringify(event.data)}`,
    "",
    "",
  ].join("\n");
}

export function sseHeaders(): HeadersInit {
  return {
    "content-type": "text/event-stream; charset=utf-8",
    "cache-control": "no-cache, no-transform",
    connection: "keep-alive",
  };
}
