export type FailureReason =
  /** The service does not accept the key. */
  | 'key'
  | 'credit'
  /** These three come from a ChatGPT plan: nobody is signed in, it may not be used here, or its limit is reached. */
  | 'login'
  | 'plan'
  | 'usage'
  | 'model'
  /** Too many requests for now. */
  | 'busy'
  /** The model can not look at pictures, although it was sent one. */
  | 'images'
  /** The conversation is longer than the service takes. */
  | 'long'
  /** The service would not answer this for its rules. */
  | 'refused'
  | 'unreachable'
  /** The answer broke off. */
  | 'cut'
  /** The service failed by itself. */
  | 'service'
  /** The service did not understand the request. */
  | 'request';

/** Services agree on neither the status nor the words, so the words decide first. The error itself never leaves here: it can quote the key. */
export function failureOf(error: unknown): FailureReason {
  const { statusCode: status = 0, responseBody, code } = (error ?? {}) as { statusCode?: number; responseBody?: string; code?: unknown };
  // The SDK also gives the status of a stream that began well and broke off.
  const statusCode = status >= 400 ? status : undefined;
  const text = responseBody ?? (error instanceof Error ? `${error.message} ${code ?? ''}` : JSON.stringify(error) ?? '');
  // OpenAI documents these codes, and their messages can speak of billing or of the model.
  if (/subscription_sharing_usage_limit_exceeded/u.test(text)) return 'usage';
  if (/subscription_sharing_user_not_eligible|chatgpt_refused/u.test(text)) return 'plan';
  if (/chatgpt_signed_out|subscription_sharing_invalid_user|chatpass_v2_/u.test(text)) return 'login';
  if (/subscription_sharing_/u.test(text)) return /unavailable/u.test(text) ? 'service' : 'request';
  if (statusCode === 413 || /context.?(length|window)|prompt is too long|maximum context|too many tokens/iu.test(text)) return 'long';
  if (/insufficient|credit|balance|billing|exceeded your current quota|arrear|欠费|余额/iu.test(text) || statusCode === 402) return 'credit';
  if (/api[ _-]?key|authenticat|unauthorized/iu.test(text) || statusCode === 401) return 'key';
  if (/model\w*[^.]{0,80}(not[ _]?(exist|found)|does not exist|not supported for)|(unknown|invalid|no such) model/iu.test(text) || statusCode === 404) return 'model';
  if (statusCode === 400 && /image|vision|multimodal/iu.test(text)) return 'images';
  if (statusCode === 403) return 'key';
  if (statusCode === 429 || statusCode === 529 || /rate.?limit|overloaded/iu.test(text)) return 'busy';
  if (statusCode !== undefined) return statusCode >= 500 ? 'service' : 'request';
  return error instanceof Error ? 'unreachable' : 'service';
}
