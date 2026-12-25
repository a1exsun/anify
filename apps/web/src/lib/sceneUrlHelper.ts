/** Debug: force loading preview to stay visible for this many ms before loading full-res. Set to 0 to disable. */
export const DEBUG_PREVIEW_DELAY_MS = 0;

export interface ProgressiveUrls {
  preview: string; // loading preview
  mobile: string; // 500k version
  full: string; // full-res version
}

/**
 * Derive loading preview / 500k mobile / full-res URLs from a scene's splatUrl.
 *
 * Input patterns:
 *   "/r2/gs/scene-name_500k.spz"  → _500k suffix (homepage)
 *
 * Only explicit _500k assets derive decimated variants:
 *   preview: "/r2/gs/scene-name_loading.spz"
 *   mobile:  "/r2/gs/scene-name_500k.spz"
 *   full:    "/r2/gs/scene-name.spz"
 *
 * Plain ".spz" URLs are treated as single-stage assets because many
 * authored scene uploads do not have matching _100k/_500k siblings.
 */
export function getProgressiveUrls(splatUrl: string): ProgressiveUrls {
  if (splatUrl.endsWith("_500k.spz")) {
    const base = splatUrl.slice(0, -"_500k.spz".length);
    return {
      preview: `${base}_loading.spz`,
      mobile: splatUrl,
      full: `${base}.spz`,
    };
  }

  if (splatUrl.endsWith(".spz")) {
    return {
      preview: splatUrl,
      mobile: splatUrl,
      full: splatUrl,
    };
  }

  // Non-.spz URL — can't infer preview
  return {
    preview: splatUrl,
    mobile: splatUrl,
    full: splatUrl,
  };
}

/**
 * 探索页第二段只加载到 500k，不拉全量 .spz，减轻显存、降低 WebGL context lost。
 * 空 Set 表示全部场景都 cap（见 getExploreProgressiveSplatTargets）。
 */
export const EXPLORE_SPLAT_CAP_500K_SCENE_IDS = new Set<string>(['__ALL__']);

/**
 * 探索用：preview → 第二段 URL。默认第二段为 full .spz；列入 CAP 的仅为 500k。
 */
export function getExploreProgressiveSplatTargets(splatUrl: string, sceneId: string): { preview: string; full: string } {
  const u = getProgressiveUrls(splatUrl);
  const capAll = EXPLORE_SPLAT_CAP_500K_SCENE_IDS.has('__ALL__');
  const cap = capAll || EXPLORE_SPLAT_CAP_500K_SCENE_IDS.has(sceneId);
  return { preview: u.preview, full: cap ? u.mobile : u.full };
}
