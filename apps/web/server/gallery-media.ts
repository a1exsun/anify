// The public gallery bucket sends neither CORS nor a resource policy, so an isolated page can only show its media from its own origin.
export const GALLERY_VIDEO_PATH = "/gallery/dragon-flight.mp4";
const GALLERY_VIDEO_SOURCE = "https://pub-83f9b19206024371b0203adc3cf3c13b.r2.dev/Wan22_I2V_1776567741_00001.mp4";
const FORWARDED_HEADERS = ["content-length", "content-range", "etag", "last-modified"];

/** Reads one fixed public object. Nothing from the request reaches the bucket except its byte range. */
export async function serveGalleryVideo(request: Request, fetchSource: typeof fetch = fetch): Promise<Response> {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Method not allowed", { status: 405, headers: { allow: "GET, HEAD" } });
  }
  const range = request.headers.get("range");
  const source = await fetchSource(GALLERY_VIDEO_SOURCE, {
    method: request.method,
    headers: range ? { range } : {},
    redirect: "manual",
  });
  if (source.status !== 200 && source.status !== 206 && source.status !== 416) {
    await source.body?.cancel();
    return new Response("Gallery media is unavailable", { status: 502 });
  }
  const headers = new Headers({
    "accept-ranges": "bytes",
    "cache-control": "public, max-age=86400",
    "content-type": "video/mp4",
    "x-content-type-options": "nosniff",
  });
  for (const name of FORWARDED_HEADERS) {
    const value = source.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new Response(source.body, { status: source.status, headers });
}
