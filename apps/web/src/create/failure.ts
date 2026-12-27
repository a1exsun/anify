export type FailureReason =
  /** The service does not accept the key. */
  | 'key'
  | 'credit'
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
  const { statusCode: status = 0, responseBody } = (error ?? {}) as { statusCode?: number; responseBody?: string };
  // The SDK also gives the status of a stream that began well and broke off.
  const statusCode = status >= 400 ? status : undefined;
  const text = responseBody ?? (error instanceof Error ? error.message : JSON.stringify(error) ?? '');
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
