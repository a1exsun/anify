import { parseUeSceneUrl } from './config.ts';

export const apartmentUrl = parseUeSceneUrl(import.meta.env.VITE_UE_SCENE_URL);
export const isolationConfigured = Boolean(apartmentUrl);
