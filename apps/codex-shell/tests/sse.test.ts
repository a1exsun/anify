import { describe, expect, it } from "vitest";
import { formatSseEvent } from "../src/shared/sse.js";

describe("formatSseEvent", () => {
  it("serializes versioned public events as SSE", () => {
    const output = formatSseEvent(7, {
      type: "message.completed",
      data: {
        version: 1,
        runId: "run-1",
        messageId: "message-1",
        text: "hello",
      },
    });

    expect(output).toContain("id: 7\n");
    expect(output).toContain("event: message.completed\n");
    expect(output).toContain('data: {"version":1,"runId":"run-1","messageId":"message-1","text":"hello"}');
    expect(output).not.toContain('"type"');
    expect(output.endsWith("\n\n")).toBe(true);
  });
});
