import type { CodexSseFrame } from "./types";

function findFrameBoundary(buffer: string): { index: number; length: number } | null {
  const lf = buffer.indexOf("\n\n");
  const crlf = buffer.indexOf("\r\n\r\n");
  if (lf < 0 && crlf < 0) return null;
  if (crlf >= 0 && (lf < 0 || crlf < lf)) return { index: crlf, length: 4 };
  return { index: lf, length: 2 };
}

/** @internal Exported only for focused stream parser tests. */
export function parseSseFrame(rawFrame: string): CodexSseFrame | null {
  const data: string[] = [];
  let id: string | undefined;
  let event: string | undefined;

  for (const rawLine of rawFrame.split(/\r?\n/u)) {
    if (!rawLine || rawLine.startsWith(":")) continue;
    const separator = rawLine.indexOf(":");
    const field = separator < 0 ? rawLine : rawLine.slice(0, separator);
    const rawValue = separator < 0 ? "" : rawLine.slice(separator + 1);
    const value = rawValue.startsWith(" ") ? rawValue.slice(1) : rawValue;

    if (field === "data") data.push(value);
    if (field === "event") event = value;
    if (field === "id" && !value.includes("\0")) id = value;
  }

  if (data.length === 0) return null;
  return { id, event, data: data.join("\n") };
}

export async function* decodeSseStream(
  stream: ReadableStream<Uint8Array>,
): AsyncGenerator<CodexSseFrame> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let boundary = findFrameBoundary(buffer);
      while (boundary) {
        const rawFrame = buffer.slice(0, boundary.index);
        buffer = buffer.slice(boundary.index + boundary.length);
        const frame = parseSseFrame(rawFrame);
        if (frame) yield frame;
        boundary = findFrameBoundary(buffer);
      }
    }
  } finally {
    reader.releaseLock();
  }

  buffer += decoder.decode();
  const frame = parseSseFrame(buffer);
  if (frame) yield frame;
}
