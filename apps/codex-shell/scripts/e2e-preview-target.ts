import assert from "node:assert/strict";

export const PREVIEW_WEB_ORIGIN = "https://anify-web-preview.xsun.workers.dev";
const PREVIEW_CODEX_GATEWAY = `${PREVIEW_WEB_ORIGIN}/api/codex/`;

export function resolvePreviewCodexGateway(value: string): string {
  const gateway = value.endsWith("/") ? value : `${value}/`;
  assert.equal(
    gateway,
    PREVIEW_CODEX_GATEWAY,
    `E2E_BASE_URL must be ${PREVIEW_CODEX_GATEWAY} because cloud E2E resets the Preview save`,
  );
  return gateway;
}

export function previewPlayerSaveUrl(): URL {
  return new URL("/api/v1/player/save", PREVIEW_WEB_ORIGIN);
}
