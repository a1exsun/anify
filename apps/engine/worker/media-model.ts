import imageGraph from '../deploy/comfyui/workflows/image.json' with { type: 'json' };
import videoGraph from '../deploy/comfyui/workflows/video.json' with { type: 'json' };

export type MediaKind = 'image' | 'video';
export type MediaInput = {
  adventure_session_id: string;
  summary: string;
  prompt: string;
  illustration?: { operation_id: string; turn_number: number };
  /** Path of a file on the website that stands in for a render, as the world names it. */
  fixed_asset?: string;
};
export type MediaJob = MediaInput & {
  task_id: string;
  kind: MediaKind;
  status: 'queued' | 'running' | 'completed' | 'failed';
  created_at: number;
  updated_at: number;
  error: string | null;
  asset_key: string | null;
};
export type MediaEnvironment = {
  OIY_IMAGE_ENDPOINT?: string;
  OIY_VIDEO_ENDPOINT?: string;
  OIY_IMAGE_MODEL?: string;
  OIY_API_KEY?: string;
  ANIFY_MEDIA_ASSETS?: Pick<R2Bucket, 'put'>;
};

export function mediaEndpoint(env: MediaEnvironment, kind: MediaKind): string {
  const raw =
    kind === 'image' ? env.OIY_IMAGE_ENDPOINT : env.OIY_VIDEO_ENDPOINT;
  if (!raw || !env.OIY_API_KEY || !env.ANIFY_MEDIA_ASSETS)
    throw new Error('Adventure media service is not configured.');
  if (kind === 'image' && !env.OIY_IMAGE_MODEL)
    throw new Error('Adventure image model is not configured.');
  const url = new URL(raw);
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !/^\/endpoints\/[^/]+\/[0-9a-f-]{36}\/?$/.test(url.pathname)
  ) {
    throw new Error(
      'Adventure media requires an authenticated Oiy service endpoint.',
    );
  }
  return url.href.replace(/\/$/, '') + '/';
}

export function mediaWorkflow(
  job: Pick<MediaJob, 'kind' | 'task_id' | 'prompt'>,
  imageModel: string | undefined,
): object {
  const parameters: Record<string, string | number | undefined> = {
    $imageModel: imageModel,
    $prompt: job.prompt,
    $seed: parseInt(job.task_id.replaceAll('-', '').slice(0, 8), 16),
    $outputPrefix: `anify/${job.task_id}`,
  };
  const render = (value: unknown): unknown => {
    if (typeof value === 'string')
      return Object.hasOwn(parameters, value) ? parameters[value] : value;
    if (Array.isArray(value)) return value.map(render);
    if (value && typeof value === 'object')
      return Object.fromEntries(
        Object.entries(value).map(([key, item]) => [key, render(item)]),
      );
    return value;
  };
  return render(job.kind === 'image' ? imageGraph : videoGraph) as object;
}

export function outputFile(
  entry: Record<string, unknown>,
  kind: MediaKind,
): Record<string, string> | null {
  const extension = kind === 'image' ? '.png' : '.mp4';
  const outputs = entry.outputs;
  if (!outputs || typeof outputs !== 'object') return null;
  for (const node of Object.values(outputs)) {
    if (!node || typeof node !== 'object') continue;
    for (const list of Object.values(node)) {
      if (!Array.isArray(list)) continue;
      for (const item of list) {
        if (
          !item ||
          typeof item.filename !== 'string' ||
          !item.filename.endsWith(extension)
        )
          continue;
        if (item.type !== undefined && item.type !== 'output') continue;
        return {
          filename: item.filename,
          subfolder: typeof item.subfolder === 'string' ? item.subfolder : '',
          type: 'output',
        };
      }
    }
  }
  return null;
}
