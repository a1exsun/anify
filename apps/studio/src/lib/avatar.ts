import { storage } from '@/firebase'
import type { User } from 'firebase/auth'
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage'

/** The same size, format and place as in apps/web/src/lib/player-avatar.ts, so that an account has one avatar in both. */
const MAX_SIZE = 512
const FORMAT = 'image/png'

/** Cuts the largest square out of the middle of a picture and shrinks it. */
export async function shrinkAvatar(file: File): Promise<Blob> {
  const image = await createImageBitmap(file)
  const side = Math.min(image.width, image.height)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = Math.min(MAX_SIZE, side)
  canvas
    .getContext('2d')!
    .drawImage(
      image,
      (image.width - side) / 2,
      (image.height - side) / 2,
      side,
      side,
      0,
      0,
      canvas.width,
      canvas.height
    )
  image.close()
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Not encoded'))),
      FORMAT
    )
  )
}

export async function uploadAvatar(user: User, avatar: Blob): Promise<string> {
  const target = ref(storage, `avatars/${user.uid}/avatar.png`)
  await uploadBytes(target, avatar, { contentType: FORMAT })
  return getDownloadURL(target)
}
