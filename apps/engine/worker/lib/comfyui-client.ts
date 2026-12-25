// worker/lib/comfyui-client.ts — ComfyUI HTTP client shared by the DO and the
// /api/v1/comfyui-i2v route. Pure data layer: takes a baseUrl, does fetch, no
// I/O assumptions (caller injects fetch for tests).

export type ComfyUISubmitOptions = {
  baseUrl: string;
  clientId?: string;
  fetchImpl?: typeof fetch;
};

export type ComfyUISubmitResult = {
  promptId: string;
};

export type ComfyUIHistoryEntry = {
  prompt_id?: string;
  status?: { status_str?: string; error?: string; messages?: unknown[] };
  outputs?: Record<string, unknown>;
};

export type ComfyUIHistoryResult = {
  status: 'success' | 'error' | 'pending' | 'missing';
  entry: ComfyUIHistoryEntry | null;
  errorMessage?: string;
};

const DEFAULT_POLL_TIMEOUT_MS = 10_000;

function normalizeBaseUrl(raw: string): string {
  return raw.replace(/\/$/, '');
}

export async function submitToComfyUI(
  workflow: object,
  options: ComfyUISubmitOptions,
): Promise<ComfyUISubmitResult> {
  if (!options.baseUrl) {
    throw new Error('COMFYUI_BASE_URL is required to submit prompts');
  }
  const baseUrl = normalizeBaseUrl(options.baseUrl);
  const fetchImpl = options.fetchImpl ?? fetch;
  const body: Record<string, unknown> = { prompt: workflow };
  if (options.clientId) body.client_id = options.clientId;

  const response = await fetchImpl(`${baseUrl}/prompt`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => '');
    throw new Error(
      `ComfyUI /prompt failed with HTTP ${response.status}${errorText ? `: ${errorText.slice(0, 200)}` : ''}`,
    );
  }

  const payload = await response.json() as { prompt_id?: string };
  if (!payload.prompt_id) {
    throw new Error('ComfyUI /prompt response missing prompt_id');
  }
  return { promptId: payload.prompt_id };
}

export async function getComfyUIHistory(
  promptId: string,
  options: { baseUrl: string; fetchImpl?: typeof fetch; timeoutMs?: number },
): Promise<ComfyUIHistoryResult> {
  if (!options.baseUrl) {
    throw new Error('COMFYUI_BASE_URL is required to poll history');
  }
  const baseUrl = normalizeBaseUrl(options.baseUrl);
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_POLL_TIMEOUT_MS;

  let response: Response;
  try {
    response = await fetchImpl(`${baseUrl}/history/${encodeURIComponent(promptId)}`, {
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    // Treat timeout / network error as "still pending" so the DO can re-arm
    // the alarm rather than marking the task errored on a transient blip.
    return { status: 'pending', entry: null };
  }

  if (response.status === 404) {
    return { status: 'missing', entry: null };
  }
  if (!response.ok) {
    return {
      status: 'error',
      entry: null,
      errorMessage: `ComfyUI /history HTTP ${response.status}`,
    };
  }

  const payload = await response.json() as Record<string, ComfyUIHistoryEntry | undefined>;
  const entry = payload[promptId] ?? null;
  if (!entry) {
    return { status: 'pending', entry: null };
  }

  const statusStr = entry.status?.status_str;
  if (statusStr === 'success') return { status: 'success', entry };
  if (statusStr === 'error') {
    return {
      status: 'error',
      entry,
      errorMessage: entry.status?.error ?? 'ComfyUI reported error status',
    };
  }
  return { status: 'pending', entry };
}

export function getFirstOutputFilename(entry: ComfyUIHistoryEntry): string | null {
  const outputs = entry.outputs;
  if (!outputs) return null;
  for (const nodeId of Object.keys(outputs)) {
    const nodeOutput = outputs[nodeId] as Record<string, unknown> | undefined;
    if (!nodeOutput) continue;
    for (const key of ['gifs', 'images', 'video']) {
      const arr = nodeOutput[key] as Array<{ filename?: string }> | undefined;
      if (Array.isArray(arr)) {
        for (const item of arr) {
          if (item.filename) return item.filename;
        }
      }
    }
  }
  return null;
}

export function buildComfyUIViewUrl(baseUrl: string, filename: string): string {
  return `${normalizeBaseUrl(baseUrl)}/view?filename=${encodeURIComponent(filename)}`;
}
