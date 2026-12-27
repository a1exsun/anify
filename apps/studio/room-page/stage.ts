// What the phone draws: the room of the AI in a light like that of the scene, which is no part of the room.
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'

/** As the scene lights every room: SceneRoom.cpp for the lamp, room.py for the share. */
const LIGHT = {
  exposure: 0.6,
  /** The share of its own colour that everything shows without a lamp. It is 0.45 in the scene, whose film curve makes dark parts brighter than the one of three.js. */
  ambient: 0.66,
  /** A wide lamp in the middle under the ceiling, in candelas, degrees and metres. */
  ceiling: { candelas: 22, cone: 80, core: 20, reach: 9, highest: 2.8, gap: 0.12 },
}
/** Of a photo, in pixels. */
const PHOTO = [540, 720] as const
const MAX_COVER_BYTES = 100_000

const renderer = new THREE.WebGLRenderer({ antialias: true })
renderer.shadowMap.enabled = true
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = LIGHT.exposure
document.body.prepend(renderer.domElement)

const world = new THREE.Scene()
world.background = new THREE.Color('#e9e4ea')
// Three divides the light by π on the way to the eye.
world.add(new THREE.AmbientLight('#fff', LIGHT.ambient * Math.PI))
const { candelas, cone, core, reach, highest, gap } = LIGHT.ceiling
const lamp = new THREE.SpotLight('#fff', candelas, reach, THREE.MathUtils.degToRad(cone), 1 - core / cone)
lamp.castShadow = true
lamp.shadow.mapSize.set(2048, 2048)
lamp.shadow.normalBias = 0.05
// Soft, because the lamp is wide.
lamp.shadow.radius = 5
world.add(lamp, lamp.target)

const eye = new THREE.PerspectiveCamera(60, 1, 0.05, 100)
eye.position.set(3.2, 3.4, 4.6)
const controls = new OrbitControls(eye, renderer.domElement)
controls.target.set(0, 0.9, 0)
controls.update()

let scene: THREE.Group

/** What is this close to the end of the room belongs to its wall or ceiling, in metres. */
const SHELL = 0.35

function render(camera: THREE.Camera) {
  const extent = new THREE.Box3().setFromObject(scene)
  const hidden: THREE.Object3D[] = []
  if (!extent.isEmpty()) {
    extent.getCenter(lamp.target.position)
    lamp.position.copy(lamp.target.position).setY(Math.min(extent.max.y, highest) - gap)
    lamp.target.position.y = lamp.position.y - 1
    // From outside, the walls and the ceiling on that side would hide the room.
    const size = extent.getSize(new THREE.Vector3())
    scene.traverseVisible((object) => {
      if (!(object instanceof THREE.Mesh)) return
      const box = new THREE.Box3().setFromObject(object)
      const between = (['x', 'y', 'z'] as const).some((axis) => size[axis] > 4 * SHELL && (
        (camera.position[axis] > extent.max[axis] && box.min[axis] > extent.max[axis] - SHELL) ||
        (camera.position[axis] < extent.min[axis] && box.max[axis] < extent.min[axis] + SHELL)
      ))
      if (between) hidden.push(object)
    })
  }
  for (const object of hidden) object.visible = false
  renderer.render(world, camera)
  for (const object of hidden) object.visible = true
}

export function draw() {
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  renderer.setSize(innerWidth, innerHeight)
  eye.aspect = innerWidth / innerHeight
  eye.updateProjectionMatrix()
  render(eye)
}
addEventListener('resize', draw)
controls.addEventListener('change', () => render(eye))
// The phone may take the memory of a page in the background. The draft brings the room back.
renderer.domElement.addEventListener('webglcontextrestored', () => location.reload())

export function show(room: THREE.Group) {
  if (scene) world.remove(scene)
  scene = room
  world.add(scene)
  draw()
}

export interface View {
  from?: Iterable<number>
  to?: Iterable<number>
  fov?: number
  cover?: boolean
}

/** A photo as the base64 of a JPEG file, by default of what the user sees. */
export function photograph({ from = eye.position, to = controls.target, fov = 60, cover }: View): string {
  const camera = new THREE.PerspectiveCamera(fov, PHOTO[0] / PHOTO[1], 0.05, 100)
  camera.position.fromArray([...from])
  camera.lookAt(new THREE.Vector3().fromArray([...to]))
  renderer.setPixelRatio(1)
  let picture = ''
  // A cover full of fine detail gets smaller, because Safari keeps it large at any quality.
  for (let scale = 1; !picture || (cover && picture.length * 0.75 > MAX_COVER_BYTES); scale *= 0.8) {
    renderer.setSize(Math.round(PHOTO[0] * scale), Math.round(PHOTO[1] * scale), false)
    render(camera)
    picture = renderer.domElement.toDataURL('image/jpeg', 0.82).split(',')[1]
  }
  draw()
  return picture
}
