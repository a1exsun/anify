import type { Connections, Drawing } from './connection.ts';
import { failureOf, type FailureReason } from './failure.ts';
import { PROVIDERS, sendToService, ServiceError } from './providers.ts';

/** Who draws, and with which key. */
export interface PictureConnection extends Drawing {
  baseUrl: string;
  key: string;
}

/** Nobody looks at a picture here, but a service may draw in another format than webp. */
type PictureFailure = Exclude<FailureReason, 'images' | 'login' | 'plan' | 'usage'> | 'webp';

export class PictureError extends Error {
  readonly reason: PictureFailure;
  constructor(reason: PictureFailure) { super(reason); this.reason = reason; }
}

/** The models of OpenAI that draw on a transparent background, as its documentation said on 2026-12-28. Its list of models does not tell. */
const OPENAI_MODELS = [
  { id: 'gpt-image-2.6-flare', name: 'GPT Image 2.6 Flare' },
  { id: 'gpt-image-2.6-sunburst', name: 'GPT Image 2.6 Sunburst' },
  { id: 'gpt-image-2.5-flare', name: 'GPT Image 2.5 Flare' },
  { id: 'gpt-image-2.5-sunburst', name: 'GPT Image 2.5 Sunburst' },
];
export const FIRST_MODEL = { openai: 'gpt-image-2.6-flare', openrouter: 'openai/gpt-image-2.6-flare' };

/** The choice of the player, or else a key that is here anyway. Undefined until there is a key of OpenAI or OpenRouter, or a choice with a model. */
export function pictureConnection({ keys, custom, drawing }: Connections): PictureConnection | undefined {
  if (drawing && !drawing.model) return undefined;
  if (drawing?.using === 'custom') return custom && { ...drawing, baseUrl: custom.baseUrl, key: custom.key };
  const using = drawing?.using ?? (['openai', 'openrouter'] as const).find((provider) => keys[provider]);
  const key = using && keys[using]?.key;
  return key ? { using, model: drawing?.model ?? FIRST_MODEL[using], baseUrl: PROVIDERS[using].baseUrl, key } : undefined;
}

interface PictureModel {
  id: string;
  name: string;
  supported_parameters: Partial<Record<string, { values?: string[] }>>;
}

/** Only models that can deliver a portrait as it is needed, because an iPhone can not turn another picture into a small webp. */
export async function loadPictureModels(using: 'openai' | 'openrouter', signal?: AbortSignal): Promise<{ id: string; name: string }[]> {
  if (using === 'openai') return OPENAI_MODELS;
  const response = await sendToService(`${PROVIDERS.openrouter.baseUrl}/images/models`, { signal });
  if (!response.ok) throw new ServiceError(response.status, await response.text());
  const { data } = await response.json() as { data: PictureModel[] };
  return data.filter(({ supported_parameters: { background, output_format, output_compression } }) =>
    background?.values?.includes('transparent') && output_format?.values?.includes('webp') && output_compression)
    .map(({ id, name }) => ({ id, name }));
}

/** Draws one upright picture with a transparent background. It is never asked for again by itself, since each costs the player. Throws a PictureError, or the reason of the signal. */
export async function drawPicture({ connection: { using, model, baseUrl, key }, prompt, signal }: {
  connection: PictureConnection;
  prompt: string;
  signal?: AbortSignal;
}): Promise<Blob> {
  try {
    const response = await sendToService(`${baseUrl}/images/generations`, {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json', ...key && { Authorization: `Bearer ${key}` } },
      body: JSON.stringify({
        model, prompt, background: 'transparent', output_format: 'webp', output_compression: 80,
        // Not every model behind OpenRouter takes pixels.
        ...using === 'openrouter' ? { aspect_ratio: '2:3' } : { size: '1024x1536' },
      }),
    });
    if (!response.ok) throw new ServiceError(response.status, await response.text());
    const body = await response.json().catch(() => { throw new PictureError('cut'); }) as { data?: { b64_json?: string }[] };
    const picture = body.data?.[0]?.b64_json;
    if (!picture) throw new PictureError('service');
    // Another service may ignore the format, and only a webp can be kept. This is how each begins.
    if (!picture.startsWith('UklGR')) throw new PictureError('webp');
    return new Blob([Uint8Array.from(atob(picture), (byte) => byte.charCodeAt(0))], { type: 'image/webp' });
  } catch (error) {
    signal?.throwIfAborted();
    throw error instanceof PictureError ? error : new PictureError(reasonOf(error));
  }
}

function reasonOf(error: unknown): PictureFailure {
  // OpenAI says moderation_blocked, and OpenRouter tells what it flagged or blocked.
  if (error instanceof ServiceError && [400, 403].includes(error.statusCode) && /moderation|safety|content.?policy|flagged|blocked/iu.test(error.responseBody)) return 'refused';
  const reason = failureOf(error);
  // Any complaint here speaks of images, not only that of a model that can not see one. A ChatGPT plan draws nothing.
  return reason === 'images' || reason === 'login' || reason === 'plan' || reason === 'usage' ? 'request' : reason;
}
