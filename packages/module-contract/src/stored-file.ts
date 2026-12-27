const TYPES = { glb: 'model/gltf-binary', jpg: 'image/jpeg', webp: 'image/webp' };

/** A file as the bucket gets it, under a name that follows from its content. `name` is its path in the folder of the module. */
export async function storedFile(kind: 'room' | 'world' | 'character', name: string, bytes: Uint8Array<ArrayBuffer>) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  const sha256 = Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
  const ending = name.split('.')[1] as keyof typeof TYPES;
  return { name, bytes, type: TYPES[ending], sha256, key: `modules/${kind}s/${sha256}.${ending}` };
}
export type StoredFile = Awaited<ReturnType<typeof storedFile>>;
