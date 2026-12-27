import { AmbientLight, Box3, DirectionalLight, OrthographicCamera, Scene, Vector3, WebGLRenderer } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const HEIGHT = 96;

/** Pictures of the fronts of the pieces, for the buttons. */
export async function drawPieces(model: ArrayBuffer, pieces: string[]): Promise<Record<string, string>> {
  const { scene: { children } } = await new GLTFLoader().parseAsync(model, '');
  const renderer = new WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  try {
    return Object.fromEntries(pieces.flatMap((name) => {
      const piece = children.find((child) => child.userData.name === name || child.name === name);
      if (!piece) return [];
      piece.position.set(0, 0, 0);
      const box = new Box3().setFromObject(piece);
      const [size, middle] = [box.getSize(new Vector3()), box.getCenter(new Vector3())];
      const camera = new OrthographicCamera(-size.x / 2, size.x / 2, size.y / 2, -size.y / 2, 0, size.z + 2);
      camera.position.set(middle.x, middle.y, box.max.z + 1);
      const sun = new DirectionalLight(0xffffff, 2);
      sun.position.set(0, 1, 2);
      renderer.setSize(Math.max(1, Math.round(HEIGHT * size.x / size.y)), HEIGHT);
      renderer.render(new Scene().add(new AmbientLight(0xffffff, 2), sun, piece), camera);
      return [[name, renderer.domElement.toDataURL()]];
    }));
  } finally {
    renderer.dispose();
    renderer.forceContextLoss();
  }
}
