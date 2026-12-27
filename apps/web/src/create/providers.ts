/** The three interfaces that services speak: OpenAI Responses, Chat Completions and Anthropic Messages. */
export type Format = 'responses' | 'chat' | 'messages';

/** What a service needs to answer. */
export interface Endpoint {
  format: Format;
  baseUrl: string;
  key: string;
}

export interface ListedModel {
  id: string;
  name: string;
  /** Whether it can look at pictures. Many services do not say. */
  vision?: boolean;
}

/** All of them answer a page of another site, as a question without a key showed on 2026-12-28. `keyPage` is where the player makes a key. */
export const PROVIDERS = {
  openai: { name: 'OpenAI', format: 'responses', baseUrl: 'https://api.openai.com/v1', models: '/models',
    keyPage: 'https://platform.openai.com/api-keys' },
  anthropic: { name: 'Claude', format: 'messages', baseUrl: 'https://api.anthropic.com/v1', models: '/models?limit=1000',
    keyPage: 'https://platform.claude.com/settings/keys' },
  google: { name: 'Gemini', format: 'chat', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', models: '/models',
    keyPage: 'https://aistudio.google.com/apikey' },
  openrouter: { name: 'OpenRouter', format: 'chat', baseUrl: 'https://openrouter.ai/api/v1', models: '/models',
    keyPage: 'https://openrouter.ai/settings/keys' },
  deepseek: { name: 'DeepSeek', format: 'chat', baseUrl: 'https://api.deepseek.com', models: '/models',
    keyPage: 'https://platform.deepseek.com/api_keys' },
  kimi: { name: 'Kimi', format: 'chat', baseUrl: 'https://api.moonshot.cn/v1', models: '/models',
    keyPage: 'https://platform.kimi.com/console/api-keys' },
  qwen: { name: '通义千问 Qwen', format: 'chat', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', models: '/models',
    keyPage: 'https://bailian.console.aliyun.com/?tab=model#/api-key' },
  doubao: { name: '豆包 Doubao', format: 'chat', baseUrl: 'https://ark.cn-beijing.volces.com/api/v3', models: '/models',
    keyPage: 'https://console.volcengine.com/ark/region:ark+cn-beijing/apiKey' },
  xai: { name: 'xAI Grok', format: 'chat', baseUrl: 'https://api.grok.com/v1', models: '/language-models',
    keyPage: 'https://console.x.ai/team/default/api-keys' },
  siliconflow: { name: '硅基流动 SiliconFlow', format: 'chat', baseUrl: 'https://api.siliconflow.cn/v1', models: '/models?sub_type=chat',
    keyPage: 'https://cloud.siliconflow.cn/account/ak' },
} satisfies Record<string, { name: string; format: Format; baseUrl: string; models: string; keyPage: string }>;

export type ProviderId = keyof typeof PROVIDERS;

/** Anthropic refuses pages without this header. It stands for: the key is the visitor's own. */
export const FROM_A_PAGE = { 'anthropic-dangerous-direct-browser-access': 'true' };

/** Sends a request with a key of the player, which must reach the chosen service and nobody else. */
export const sendToService: typeof fetch = (url, init) => {
  const headers = new Headers(init?.headers);
  // The SDK names itself here. Safari really sends it, and services do not allow that header from a page.
  headers.delete('user-agent');
  return fetch(url, { ...init, headers, credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer' });
};

export class ServiceError extends Error {
  readonly statusCode: number;
  readonly responseBody: string;

  constructor(statusCode: number, responseBody: string) {
    super(`The service answered ${statusCode}.`);
    this.statusCode = statusCode;
    this.responseBody = responseBody;
  }
}

interface Entry {
  id: string;
  name?: string;
  display_name?: string;
  supports_image_in?: boolean;
  capabilities?: { image_input?: { supported?: boolean } };
  input_modalities?: string[];
  output_modalities?: string[];
  architecture?: Entry;
  modalities?: Entry;
  supported_parameters?: string[];
}

/** Models for other work, which many services list among those that chat. */
const NO_CHAT = /(^|[-_/.])(embed(ding)?s?|rerank(er)?|bge|moderation|whisper|tts|asr|audio|realtime|transcribe|live|image|imagen|images|dall-e|sora|veo|video|t2i|t2v|i2v|instruct-0914|davinci|babbage)([-_/.\d]|$)/iu;

export async function loadModels({ format, baseUrl, key }: Endpoint, path = '/models', signal?: AbortSignal): Promise<ListedModel[]> {
  const response = await sendToService(baseUrl + path, {
    signal,
    headers: format === 'messages' ? { 'x-api-key': key, 'anthropic-version': '2023-06-01', ...FROM_A_PAGE } : key ? { Authorization: `Bearer ${key}` } : {},
  });
  if (!response.ok) throw new ServiceError(response.status, await response.text());
  const body = await response.json() as { data?: Entry[]; models?: Entry[] };
  return (body.data ?? body.models ?? []).flatMap((entry) => {
    const { input_modalities, output_modalities } = entry.architecture ?? entry.modalities ?? entry;
    const fits = !NO_CHAT.test(entry.id) && output_modalities?.includes('text') !== false && entry.supported_parameters?.includes('tools') !== false;
    // Gemini puts "models/" before each.
    const id = entry.id.replace(/^models\//u, '');
    return fits ? [{
      id,
      name: entry.display_name ?? entry.name ?? id,
      vision: entry.supports_image_in ?? entry.capabilities?.image_input?.supported ?? input_modalities?.includes('image'),
    }] : [];
  });
}
