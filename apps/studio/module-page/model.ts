// The room as a file and back. What comes back must be the same room, however often that happens.
import type { DraftRoom } from '@anify/module-contract/room'
import * as THREE from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { GLTFLoader, type GLTFParser } from 'three/addons/loaders/GLTFLoader.js'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { base64 } from './pictures.ts'

/** An empty room. Only what is inside goes into the file, so the group itself cannot be moved. */
export function emptyScene(): THREE.Group {
  const scene = new THREE.Group()
  scene.matrixAutoUpdate = false
  return scene
}

const label = ({ type, name }: THREE.Object3D) => `${type} "${name}"`

/** Completes the shapes, takes out what the file cannot hold, so that no photo shows it, and says so. */
export function prepare(scene: THREE.Group): string[] {
  const issues: string[] = []
  const wrong: THREE.Object3D[] = []
  const seen = new Set<THREE.Material>()
  scene.traverse((object) => {
    if (object instanceof THREE.Sprite || (object instanceof THREE.Light && !(object instanceof THREE.PointLight))) wrong.push(object)
    // The scene ignores the reach in the file.
    if (object instanceof THREE.PointLight) object.distance = THREE.MathUtils.clamp(Math.sqrt(object.intensity / 0.01), 2, 8)
    // Only the lamp of the scene casts shadows.
    object.castShadow = object.receiveShadow = object instanceof THREE.Mesh
    if (!(object instanceof THREE.Mesh)) return
    const geometry: THREE.BufferGeometry = object.geometry
    if (!geometry.attributes.normal) geometry.computeVertexNormals()
    if (!geometry.index) {
      geometry.dispose()
      // In place, because other objects may share it.
      geometry.copy(mergeVertices(geometry))
    }
    for (const material of [object.material].flat() as THREE.MeshStandardMaterial[]) {
      if (seen.has(material)) continue
      seen.add(material)
      if (!material.isMeshStandardMaterial) issues.push(`${label(object)} has a ${material.type}, which the file cannot hold; use MeshStandardMaterial`)
      if (material.side === THREE.BackSide) issues.push(`${label(object)} has BackSide, which the file cannot hold; use DoubleSide or turn its faces`)
      if (material.flatShading) issues.push(`${label(object)} has flatShading, which the file cannot hold; use geometry.toNonIndexed() and then computeVertexNormals()`)
    }
  })
  for (const object of wrong) {
    object.removeFromParent()
    issues.push(`${label(object)} was taken out; a room holds only meshes and PointLights`)
  }
  return issues
}

/** Names what stands around the spawn. The scene gives every mesh one box to bump into, and drops a box that would hold the player. */
export function around(scene: THREE.Group, { spawn, noCollision = [] }: DraftRoom): string[] {
  const [radius, chest] = [0.28, 0.92]
  const issues: string[] = []
  scene.traverse((object) => {
    if (!(object instanceof THREE.Mesh) || noCollision.some((prefix) => object.name.startsWith(prefix))) return
    object.geometry.computeBoundingBox()
    const { x, z } = object.getWorldScale(new THREE.Vector3())
    const box: THREE.Box3 = object.geometry.boundingBox.clone().expandByVector(new THREE.Vector3(radius / x, 0, radius / z))
    if (box.containsPoint(object.worldToLocal(new THREE.Vector3(...spawn.position).setY(spawn.position[1] + chest))))
      issues.push(`${label(object)} reaches around the spawn, so players walk through it; make each wall an object of its own, move the spawn or add the name to noCollision`)
  })
  return issues
}

export const save = async (scene: THREE.Group) =>
  new Uint8Array((await new GLTFExporter().parseAsync(scene.children, { binary: true })) as ArrayBuffer)

/** Turns the pictures inside a model into data:, because a page inside a chat may neither read nor show the blob: of three.js. */
const picturesAsData = (parser: GLTFParser) => ({
  name: 'pictures-as-data',
  async beforeRoot() {
    Object.assign(parser, { textureLoader: new THREE.TextureLoader() })
    for (const image of parser.json.images ?? []) {
      if (image.bufferView === undefined) continue
      image.uri = `data:${image.mimeType};base64,${base64(new Uint8Array(await parser.getDependency('bufferView', image.bufferView)))}`
      delete image.bufferView
    }
  },
})

export async function load(glb: ArrayBuffer): Promise<THREE.Group> {
  const { scene: saved, parser } = await new GLTFLoader().register(picturesAsData).parseAsync(glb, '')
  const scene = emptyScene()
  // The file of an empty room holds no scene.
  for (const child of [...(saved?.children ?? [])]) scene.add(child)
  const objects: THREE.Object3D[] = []
  scene.traverse((object) => objects.push(object))
  for (const object of objects) {
    // The loader changes names that repeat or hold spaces, and invents missing ones.
    object.name = object.userData.name ?? ''
    delete object.userData.name
    // It also splits a mesh with several materials into one mesh for each.
    const parts = object.children.filter((child): child is THREE.Mesh => {
      const source = parser.associations.get(child) as { nodes?: number; primitives?: number } | undefined
      return source?.primitives !== undefined && source.nodes === undefined
    })
    if (parts.length === 0) continue
    const mesh = new THREE.Mesh(
      mergeVertices(mergeGeometries(parts.map(({ geometry }) => geometry), true)),
      parts.map(({ material }) => material as THREE.Material)
    )
    object.remove(...parts)
    THREE.Object3D.prototype.copy.call(mesh, object, false)
    mesh.add(...object.children)
    const { parent } = object
    parent!.children[parent!.children.indexOf(object)] = mesh
    mesh.parent = parent
  }
  prepare(scene)
  return scene
}
