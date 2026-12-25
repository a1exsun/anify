import { parseUeSceneUrl } from '../src/explore-ue/config.ts';
import { parseGameOrigins } from '../src/game-host/contract.ts';

const reserved = new Set([
  'https://anify.ai', 'https://preview.anify.ai', 'https://api.anify.ai', 'https://api.preview.anify.ai',
  'https://anify-web-preview.xsun.workers.dev', 'https://anify-web-production.xsun.workers.dev',
  'https://anify-oiy-ai.firebaseapp.com',
]);

export function checkPreviewOrigins(games = '', sceneUrl = '') {
  const gameOrigins = parseGameOrigins(games, '');
  const scene = parseUeSceneUrl(sceneUrl);
  const sceneOrigins = scene ? [new URL(scene).origin] : [];
  const origins = [...gameOrigins, ...sceneOrigins];
  if (scene && scene !== 'https://ue-preview.anify.ai/?sw=0') throw new Error('Unexpected Preview apartment URL');
  if (gameOrigins.includes('https://ue-preview.anify.ai') || gameOrigins.join(',') !== games || sceneOrigins.some((origin) => gameOrigins.includes(origin))
    || origins.some((origin) => !origin.startsWith('https://') || reserved.has(origin)
      || parseGameOrigins(origin, '').length !== 1 || ['localhost', '127.0.0.1'].includes(new URL(origin).hostname))) {
    throw new Error('Preview requires separate HTTPS origins for Web, Firebase, Engine, games and UE.');
  }
}

if (import.meta.main) checkPreviewOrigins(process.env.VITE_GAME_ORIGINS, process.env.VITE_UE_SCENE_URL);
