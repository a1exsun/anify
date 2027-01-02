import {
  AnimationMixer, Box3, CanvasTexture, CircleGeometry, DirectionalLight, LoadingManager, MathUtils, Mesh, MeshBasicMaterial, type Object3D, PerspectiveCamera, PMREMGenerator,
  Scene, SRGBColorSpace, Vector3, WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

/** The free space of the canvas above the head and below the feet, in heights of the person. What an arm or a skirt does between two samples and the shadow need it. */
const MARGIN = 0.05;
/** The distance of the camera, in heights of the person. From nearer, a hand towards the player looks too large. */
const DISTANCE = 5;
/** How much wider the canvas is than the person, as what is nearer looks larger. */
const ROOM = 1.15;
/** How many moments of the animation are measured, and about how many points of each mesh, because a phone moves every point with its bones in JavaScript. */
const MOMENTS = 4;
const POINTS = 2000;
const TURN_PER_PIXEL = 0.01;

/** Adds the posed person to `box` and returns the reach around the vertical axis of the origin, of everything and of what is near the ground. */
function measure(person: Object3D, box: Box3) {
  const point = new Vector3();
  const points: Vector3[] = [];
  person.updateMatrixWorld(true);
  person.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    const { count } = object.geometry.attributes.position;
    for (let index = 0; index < count; index += Math.ceil(count / POINTS)) {
      points.push(object.getVertexPosition(index, point).applyMatrix4(object.matrixWorld).clone());
    }
  });
  for (const each of points) box.expandByPoint(each);
  const knee = MathUtils.lerp(box.min.y, box.max.y, 0.2);
  const reach = (among: Vector3[]) => among.reduce((most, { x, z }) => Math.max(most, Math.hypot(x, z)), 0);
  return { body: reach(points), feet: reach(points.filter(({ y }) => y < knee)) };
}

/** A soft round shadow on the ground. It does not follow the shape, which would take a second picture of the person in every frame. */
function shadow(radius: number) {
  const picture = document.createElement('canvas');
  picture.width = picture.height = 128;
  const context = picture.getContext('2d')!;
  const soft = context.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [at, strength] of [[0, 0.75], [0.4, 0.5], [0.7, 0.14], [1, 0]]) soft.addColorStop(at, `rgba(24, 14, 22, ${strength})`);
  context.fillStyle = soft;
  context.fillRect(0, 0, 128, 128);
  const map = new CanvasTexture(picture);
  map.colorSpace = SRGBColorSpace;
  const ground = new Mesh(new CircleGeometry(radius, 48), new MeshBasicMaterial({ map, transparent: true, depthWrite: false }));
  ground.rotation.x = -Math.PI / 2;
  // Transparent hair and cloth would otherwise be drawn before it from some sides.
  ground.renderOrder = -1;
  return ground;
}

/**
 * Loads the person and shows them in the canvas, which gets the size at which the person is as high as its parent and stands on the lower edge of it.
 * Resolves once the first picture is drawn. The signal ends everything and frees the memory.
 */
export async function showPerson(canvas: HTMLCanvasElement, address: string, signal: AbortSignal): Promise<void> {
  signal.throwIfAborted();
  const manager = new LoadingManager();
  const stopLoading = () => manager.abort();
  signal.addEventListener('abort', stopLoading);
  const { scene: person, animations } = await new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder).loadAsync(address);
  signal.removeEventListener('abort', stopLoading);
  signal.throwIfAborted();

  const mixer = new AnimationMixer(person);
  const idle = animations.find(({ name }) => name === 'Idle');
  if (idle) mixer.clipAction(idle).play();
  const box = new Box3();
  let [body, feet] = [0, 0];
  for (let moment = idle ? MOMENTS - 1 : 0; moment >= 0; moment--) {
    mixer.setTime((idle?.duration ?? 0) * moment / MOMENTS);
    const reach = measure(person, box);
    [body, feet] = [Math.max(body, reach.body), Math.max(feet, reach.feet)];
  }
  const height = box.max.y - box.min.y;
  if (!(height > 0)) throw new Error(`Nobody is in ${address}`);
  // The sphere that three measures once does not follow the bones, and the person is always in the picture.
  person.traverse((object) => { object.frustumCulled = false; });

  const ground = shadow(feet * 1.5);
  ground.position.y = box.min.y;
  const sun = new DirectionalLight(0xfff1e0, 1.7);
  sun.position.set(-1, 2, 2.5);
  const scene = new Scene().add(ground, sun, person);
  const view = height * (1 + 2 * MARGIN);
  const width = 2 * ROOM * Math.max(body, feet * 1.5);
  const camera = new PerspectiveCamera(2 * MathUtils.radToDeg(Math.atan(view / 2 / (height * DISTANCE))), width / view, height / 10, height * DISTANCE * 2);
  camera.position.set(0, box.min.y + height / 2, height * DISTANCE);
  Object.assign(canvas.style, { aspectRatio: `${width / view}`, height: `${(1 + 2 * MARGIN) * 100}%`, bottom: `${-MARGIN * 100}%` });

  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true });
  signal.addEventListener('abort', () => {
    cancelAnimationFrame(pending);
    size.disconnect();
    renderer.dispose();
    renderer.forceContextLoss();
  });
  const light = () => {
    const generator = new PMREMGenerator(renderer);
    scene.environment = generator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.5;
    generator.dispose();
  };
  const fit = () => {
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    renderer.render(scene, camera);
  };

  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let pending = 0;
  let last = performance.now();
  // The browser asks for no frames while the page is hidden.
  const frame = (now: number) => {
    pending = 0;
    if (still.matches) mixer.setTime(0);
    else if (idle) {
      // After a pause the animation goes on where it was.
      mixer.update(MathUtils.clamp((now - last) / 1000, 0, 0.1));
      draw();
    }
    last = now;
    renderer.render(scene, camera);
  };
  const draw = () => { pending ||= requestAnimationFrame(frame); };

  let held = 0;
  canvas.addEventListener('pointerdown', ({ pointerId, isPrimary, clientX }) => {
    if (!isPrimary) return;
    canvas.setPointerCapture(pointerId);
    held = clientX;
  }, { signal });
  canvas.addEventListener('pointermove', ({ pointerId, clientX }) => {
    if (!canvas.hasPointerCapture(pointerId)) return;
    person.rotation.y += (clientX - held) * TURN_PER_PIXEL;
    held = clientX;
    draw();
  }, { signal });
  still.addEventListener('change', draw, { signal });
  // A phone takes the memory of a page in the background. three sends its own data again, but not what it has drawn itself.
  canvas.addEventListener('webglcontextrestored', () => { light(); draw(); }, { signal });
  light();
  fit();
  draw();
  const size = new ResizeObserver(fit);
  size.observe(canvas);
}
