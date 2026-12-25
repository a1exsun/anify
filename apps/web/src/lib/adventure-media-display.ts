/** The only public files Campaign 0 shows. Engine links them on its own origin, where a cross-origin isolated page may not load them. */
const FIXED_MEDIA = ['immersive-1.png', 'immersive-2.png', 'immersive-3.png', 'gen-1.png', 'gen-1.mp4'].map((name) => `/r2/intro/${name}`);
const LOCAL_PAGE = /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/u;
const LOCAL_ENGINE = /^http:\/\/(?:localhost|127\.0\.0\.1|\[::1\]):\d+$/u;
/** Engine's local environment links its media here. */
const PREVIEW_ENGINE = 'https://api.preview.anify.ai';

const isMediaOrigin = (origin: string) => origin === PREVIEW_ENGINE
  || (LOCAL_ENGINE.test(origin) && URL.canParse(origin) && new URL(origin).origin === origin);

/** A local or Preview page shows a fixed file through its own `/r2` when the build declares the one origin that serves the same files; any other URL stays as it is.
 * @internal Exported only for focused media URL tests. */
export function localMediaUrl(url: string, pageOrigin: string, mediaOrigin: string | undefined): string {
  const preview = pageOrigin === 'https://preview.anify.ai' || pageOrigin === 'https://anify-web-preview.xsun.workers.dev';
  if (!mediaOrigin || !(preview ? mediaOrigin === PREVIEW_ENGINE : LOCAL_PAGE.test(pageOrigin) && isMediaOrigin(mediaOrigin))) return url;
  const path = FIXED_MEDIA.find((fixed) => url === fixed || url === mediaOrigin + fixed);
  return path ? pageOrigin + path : url;
}

/** For `src` only: tasks and bookmarks keep the URL Engine gave them. */
export function displayMediaUrl(url: string): string {
  return localMediaUrl(url, window.location.origin, import.meta.env.VITE_ADVENTURE_MEDIA_ORIGIN);
}
