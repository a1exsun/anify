// What a character may hold, for the fields of Web and the tools of its AI. No Zod here, so that a page can load it at once.

/** How many characters each text may have at most. */
export const CHARACTER_LIMITS = { author: 80, name: 80, title: 80, description: 500, greeting: 500, persona: 6000 } as const;
/** Every character is an adult. */
export const MIN_AGE = 18;
export const MAX_PORTRAIT_BYTES = 1_000_000;
export const MAX_PORTRAIT_WIDTH = 1536;
export const MAX_PORTRAIT_HEIGHT = 1536;
/** What a phone can load and draw beside the page. */
export const CHARACTER_MODEL = {
  bytes: 8 * 1024 * 1024,
  /** Of the glTF text inside. Reading it takes many times its size in memory. */
  jsonBytes: 3 * 1024 * 1024,
  triangles: 100_000,
  vertices: 300_000,
  imageSide: 2048,
  /** In all pictures together. */
  pixels: 8 * 2048 * 2048,
  /** What the meshes and animations may take once they are unpacked. */
  unpackedBytes: 64 * 1024 * 1024,
  extensions: ['EXT_meshopt_compression', 'KHR_mesh_quantization', 'EXT_texture_webp', 'KHR_materials_unlit', 'KHR_texture_transform'] as readonly string[],
};
