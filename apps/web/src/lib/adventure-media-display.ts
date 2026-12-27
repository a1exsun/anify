/** The only public files Campaign 0 shows. Engine links them on its own origin, where a cross-origin isolated page may not load them. */
const FIXED_MEDIA = ['immersive-1.png', 'immersive-2.png', 'immersive-3.png', 'gen-1.png', 'gen-1.mp4'].map((name) => `/r2/intro/${name}`);

/** A page shows a fixed file through its own `/r2`, which serves the files of the Engine that the build names; any other URL stays as it is.
 * @internal Exported only for focused media URL tests. */
export function localMediaUrl(url: string, pageOrigin: string, mediaOrigin: string): string {
  const path = FIXED_MEDIA.find((fixed) => url === fixed || url === mediaOrigin + fixed);
  return path ? pageOrigin + path : url;
}

/** For `src` only: tasks and bookmarks keep the URL Engine gave them. */
export function displayMediaUrl(url: string): string {
  return localMediaUrl(url, window.location.origin, import.meta.env.VITE_ADVENTURE_MEDIA_ORIGIN);
}
