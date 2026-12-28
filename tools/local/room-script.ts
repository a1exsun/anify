// What the fixed replies build: a bedroom in four runs after the first message, and a warmer light after the second.
// The code follows the guide for rooms in apps/studio/worker/modules/tools.ts, and studio.test.ts runs it in the real page.

export type Run = { zh: string; en: string; code: string };

const FURNITURE = `const add = (name, geometry, color, ...at) => {
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, roughness: 0.85 }))
  mesh.name = name
  mesh.position.set(...at)
  scene.add(mesh)
  return mesh
}
`;
const WHOLE_ROOM = '{ from: [1.6, 1.7, 1.7], to: [-0.5, 0.8, -1] }';

export const RUNS: Run[][] = [[
  {
    zh: '先搭好地板、四面墙和天花板',
    en: 'First the floor, the four walls and the ceiling',
    code: `${FURNITURE}
scene.clear()
add('floor', new THREE.BoxGeometry(4, 0.1, 4), '#d9b48f', 0, -0.05, 0)
add('ceiling', new THREE.BoxGeometry(4, 0.1, 4), '#fff6ee', 0, 2.75, 0)
add('wall back', new THREE.BoxGeometry(4, 2.7, 0.1), '#f3c9d3', 0, 1.35, -1.95)
add('wall front', new THREE.BoxGeometry(4, 2.7, 0.1), '#f7dfe3', 0, 1.35, 1.95)
add('wall left', new THREE.BoxGeometry(0.1, 2.7, 3.8), '#f7dfe3', -1.95, 1.35, 0)
add('wall right', new THREE.BoxGeometry(0.1, 2.7, 3.8), '#f7dfe3', 1.95, 1.35, 0)
Object.assign(room, {
  id: 'cosy-bedroom',
  author: 'Player',
  name: { zh: '暖暖的卧室', en: 'Cosy bedroom' },
  description: { zh: '一间粉色的小卧室，有床、地毯和梳妆台。', en: 'A small pink bedroom with a bed, a rug and a dressing table.' },
})
room.spawn = { position: [0.9, 0, 1.2], yaw: 25 }
look(${WHOLE_ROOM})`,
  },
  {
    zh: '摆上床和地毯',
    en: 'Now the bed and the rug',
    code: `${FURNITURE}
add('bed frame', new RoundedBoxGeometry(1.5, 0.3, 2.1, 4, 0.05), '#a9744f', -1.1, 0.15, -0.8)
add('bed mattress', new RoundedBoxGeometry(1.4, 0.25, 2, 4, 0.1), '#fffaf5', -1.1, 0.4, -0.8)
add('bed blanket', new RoundedBoxGeometry(1.46, 0.14, 1.3, 4, 0.06), '#d9829b', -1.1, 0.5, -0.45)
add('bed pillow', new RoundedBoxGeometry(0.8, 0.16, 0.4, 4, 0.08), '#ffe9ee', -1.1, 0.58, -1.5)
add('rug', new THREE.CylinderGeometry(0.75, 0.75, 0.02, 48), '#fbeee0', 0.7, 0.01, 0.4)
room.noCollision = ['rug']
look(${WHOLE_ROOM})`,
  },
  {
    zh: '在右边的墙边放梳妆台、镜子和凳子',
    en: 'A dressing table with a mirror and a stool by the right wall',
    code: `${FURNITURE}
add('table top', new RoundedBoxGeometry(0.45, 0.05, 1, 3, 0.02), '#fffaf5', 1.66, 0.74, -0.9)
add('table drawers', new RoundedBoxGeometry(0.4, 0.7, 0.35, 3, 0.02), '#f0cfd7', 1.66, 0.36, -1.2)
add('table leg', new THREE.CylinderGeometry(0.025, 0.025, 0.72, 16), '#a9744f', 1.66, 0.36, -0.46)
const mirror = add('mirror', new THREE.CylinderGeometry(0.32, 0.32, 0.03, 48), '#dfeaf2', 1.87, 1.25, -0.9)
mirror.rotation.z = Math.PI / 2
mirror.material.roughness = 0.1
add('stool', new THREE.CylinderGeometry(0.2, 0.17, 0.42, 32), '#d9829b', 1.15, 0.21, -0.9)
look({ from: [-0.6, 1.6, 1.2], to: [1.6, 0.8, -0.9] })`,
  },
  {
    zh: '挂一盏灯，再拍一张封面',
    en: 'A hanging lamp, and a photo for the cover',
    code: `${FURNITURE}
add('lamp cord', new THREE.CylinderGeometry(0.01, 0.01, 0.5, 8), '#7a5a48', 0, 2.45, -0.2)
const shade = add('lamp shade', new THREE.SphereGeometry(0.16, 32, 16), '#fff1d6', 0, 2.1, -0.2)
shade.material.emissive.set('#ffe2b0')
const light = new THREE.PointLight('#ffffff', 8)
light.name = 'lamp light'
light.position.set(0, 1.85, -0.2)
scene.add(light)
look({ from: [1.6, 1.7, 1.7], to: [-0.5, 0.8, -1], cover: true })`,
  },
], [
  {
    zh: '把灯光调暖一些',
    en: 'A warmer light',
    code: `scene.traverse((object) => {
  if (!object.isPointLight) return
  object.color.set('#ffb469')
  object.intensity = 12
})
look({ from: [1.6, 1.7, 1.7], to: [-0.5, 0.8, -1], cover: true })`,
  },
]];
