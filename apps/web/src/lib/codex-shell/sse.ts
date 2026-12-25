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
  let retry: number | undefined;

  for (const rawLine of rawFrame.split(/\r?\n/u)) {
    if (!rawLine || rawLine.startsWith(":")) continue;
    const separator = rawLine.indexOf(":");
    const field = separator < 0 ? rawLine : rawLine.slice(0, separator);
    const rawValue = separator < 0 ? "" : rawLine.slice(separator + 1);
    const value = rawValue.startsWith(" ") ? rawValue.slice(1) : rawValue;

    if (field === "data") data.push(value);
    if (field === "event") event = value;
    if (field === "id" && !value.includes("\0")) id = value;
    if (field === "retry" && /^\d+$/u.test(value)) retry = Number(value);
  }

  if (data.length === 0) return null;
  return { id, event, data: data.join("\n"), retry };
}

export async function* decodeSseStream(
  stream: ReadableStream<Uint8Array>,
): AsyncGenerator<CodexSseFrame> {
  const reader = stream.getReader();

  // Peek at first chunk to detect gzip
  const { value: firstChunk, done } = await reader.read();
  if (done) {
    reader.releaseLock();
    return;
  }

  const isGzipped = firstChunk.length >= 2 && firstChunk[0] === 0x1f && firstChunk[1] === 0x8b;

  // Build a stream that replays the first chunk then continues reading
  const baseStream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(firstChunk);
    },
    async pull(controller) {
      const { done, value } = await reader.read();
      if (done) {
        controller.close();
      } else {
        controller.enqueue(value);
      }
    },
  });

  const actualStream = isGzipped
    ? baseStream.pipeThrough(new DecompressionStream("gzip") as unknown as ReadableWritablePair<Uint8Array, Uint8Array>)
    : baseStream;

  const actualReader = actualStream.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  try {
    while (true) {
      const { done, value } = await actualReader.read();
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
    actualReader.releaseLock();
    reader.releaseLock();
  }

  buffer += decoder.decode();
  const frame = parseSseFrame(buffer);
  if (frame) yield frame;
}
