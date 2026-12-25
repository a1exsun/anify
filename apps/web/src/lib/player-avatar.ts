import { getDownloadURL, getStorage, ref, uploadBytes } from 'firebase/storage';
import { auth } from '@/firebase';

const AVATAR_MAX_SIZE = 512;

export type AvatarFormat = 'image/png' | 'image/jpeg';
const AVATAR_FORMAT: AvatarFormat = 'image/png';
const AVATAR_JPEG_QUALITY = 0.92;
const AVATAR_EXT: Record<AvatarFormat, string> = { 'image/png': 'png', 'image/jpeg': 'jpg' };

export function loadImageFromUrl(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load image'));
    img.src = src;
  });
}

export interface CropArea {
  x: number;
  y: number;
  size: number;
}

export function cropToBlob(
  img: HTMLImageElement,
  crop: CropArea,
  outputSize = AVATAR_MAX_SIZE,
  format: AvatarFormat = AVATAR_FORMAT,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const canvas = document.createElement('canvas');
    const target = Math.min(outputSize, crop.size);
    canvas.width = target;
    canvas.height = target;
    const ctx = canvas.getContext('2d');
    if (!ctx) { reject(new Error('Canvas 2D context unavailable')); return; }
    ctx.drawImage(img, crop.x, crop.y, crop.size, crop.size, 0, 0, target, target);
    canvas.toBlob(
      (blob) => { if (blob) resolve(blob); else reject(new Error('Canvas toBlob failed')); },
      format,
      format === 'image/jpeg' ? AVATAR_JPEG_QUALITY : undefined,
    );
  });
}

export async function uploadPlayerAvatar(blob: Blob): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('Not authenticated');

  const ext = AVATAR_EXT[AVATAR_FORMAT];
  const avatarRef = ref(getStorage(auth.app), `avatars/${user.uid}/avatar.${ext}`);
  await uploadBytes(avatarRef, blob, { contentType: AVATAR_FORMAT });
  return getDownloadURL(avatarRef);
}
