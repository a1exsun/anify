import { describe, expect, it } from "vitest";

import {
  PREVIEW_WEB_ORIGIN,
  previewPlayerSaveUrl,
  resolvePreviewCodexGateway,
} from "../scripts/e2e-preview-target.ts";

describe("cloud E2E Preview target", () => {
  it("accepts only the exact Preview Codex gateway", () => {
    const expected = `${PREVIEW_WEB_ORIGIN}/api/codex/`;

    expect(resolvePreviewCodexGateway(expected)).toBe(expected);
    expect(resolvePreviewCodexGateway(expected.slice(0, -1))).toBe(expected);
    expect(() => resolvePreviewCodexGateway("https://anify.ai/api/codex")).toThrow(
      /must be .*anify-web-preview\.xsun\.workers\.dev/u,
    );
  });

  it("derives the authenticated Preview Engine save endpoint", () => {
    expect(previewPlayerSaveUrl().toString()).toBe(`${PREVIEW_WEB_ORIGIN}/api/v1/player/save`);
  });
});
