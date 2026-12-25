import type { MediaJob } from './media-model.ts';

// Links signed within one window are the same, so a browser can reuse a file it has: valid for 15 to 30 minutes.
const WINDOW_SECONDS = 15 * 60;
const encode = (value: string) => new TextEncoder().encode(value);
const message = (uid: string, id: string, expires: number) =>
  encode(JSON.stringify([uid, id, expires]));
async function key(secret: string) {
  if (secret.length < 32)
    throw new Error('Media asset signing is not configured.');
  return crypto.subtle.importKey(
    'raw',
    encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
}

export async function mediaResult(
  job: MediaJob,
  uid: string,
  origin: string,
  secret: string,
) {
  let url: string | null = null;
  if (job.status === 'completed' && job.fixed_asset) {
    url = new URL(`/r2/${job.fixed_asset}`, origin).href;
  } else if (job.status === 'completed' && job.asset_key) {
    const expires =
      (Math.floor(Date.now() / 1000 / WINDOW_SECONDS) + 2) * WINDOW_SECONDS;
    const bytes = new Uint8Array(
      await crypto.subtle.sign(
        'HMAC',
        await key(secret),
        message(uid, job.task_id, expires),
      ),
    );
    const signed = new URL(
      `/api/v1/adventure-media/${job.task_id}/asset`,
      origin,
    );
    signed.search = new URLSearchParams({
      uid,
      expires: String(expires),
      signature: Array.from(bytes, (byte) =>
        byte.toString(16).padStart(2, '0'),
      ).join(''),
    }).toString();
    url = signed.href;
  }
  return {
    task_id: job.task_id,
    kind: job.kind,
    status: job.status,
    summary: job.summary,
    prompt: job.prompt,
    url,
    error: job.error,
  };
}

/** The seconds a link stays valid, or 0 when it opens nothing. */
export async function verifyMediaAsset(
  uid: string,
  id: string,
  url: URL,
  secret: string,
): Promise<number> {
  const expires = Number(url.searchParams.get('expires'));
  const signature = url.searchParams.get('signature') ?? '';
  const now = Math.floor(Date.now() / 1000);
  if (
    secret.length < 32 ||
    !Number.isSafeInteger(expires) ||
    expires <= now ||
    !/^[a-f0-9]{64}$/.test(signature)
  )
    return 0;
  const bytes = Uint8Array.from(signature.match(/../g)!, (byte) =>
    parseInt(byte, 16),
  );
  const valid = await crypto.subtle.verify(
    'HMAC',
    await key(secret),
    bytes,
    message(uid, id, expires),
  );
  return valid ? expires - now : 0;
}
