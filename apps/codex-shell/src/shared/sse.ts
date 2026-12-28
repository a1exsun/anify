import type { ModelAskedEvent, PublicRunEvent } from "./types.js";

/** An event without a number leaves the last-event-id of the reader as it is. */
export function formatSseEvent(seq: number | null, event: PublicRunEvent | ModelAskedEvent): string {
  return [
    ...(seq === null ? [] : [`id: ${seq}`]),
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
