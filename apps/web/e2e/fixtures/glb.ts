/** A red box as a glTF binary: 0.5 m wide, 1.8 m high and 0.2 m deep, on the ground. Its points are a hundredth of that, and only its bone gives them their size, as many exporters do. In `Idle` it grows a little. */
export function redPerson(): Buffer {
  const corners = [-0.25, 0.25].flatMap((x) => [0, 1.8].flatMap((y) => [-0.1, 0.1].map((z) => [x, y, z])));
  const positions = new Float32Array(corners.flat().map((length) => length / 100));
  const faces = new Uint16Array([0, 1, 3, 0, 3, 2, 4, 6, 7, 4, 7, 5, 0, 4, 5, 0, 5, 1, 2, 3, 7, 2, 7, 6, 0, 2, 6, 0, 6, 4, 1, 5, 7, 1, 7, 3]);
  const joints = new Uint8Array(8 * 4);
  const weights = new Float32Array(corners.flatMap(() => [1, 0, 0, 0]));
  const times = new Float32Array([0, 0.5, 1]);
  const scales = new Float32Array([1, 1.02, 1].flatMap((y) => [100, 100 * y, 100]));
  const parts = [positions, faces, joints, weights, times, scales].map(({ buffer }) => Buffer.from(buffer));
  const bounds = { min: [-0.0025, 0, -0.001], max: [0.0025, 0.018, 0.001] };
  const [FLOAT, SHORT, BYTE] = [5126, 5123, 5121];
  let byteOffset = 0;
  const json = Buffer.from(JSON.stringify({
    asset: { version: '2.0' }, extensionsUsed: ['KHR_materials_unlit'], scene: 0, scenes: [{ nodes: [0, 1] }],
    nodes: [{ mesh: 0, skin: 0 }, { scale: [100, 100, 100] }],
    skins: [{ joints: [1] }],
    materials: [{ pbrMetallicRoughness: { baseColorFactor: [1, 0, 0, 1] }, extensions: { KHR_materials_unlit: {} }, doubleSided: true }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, JOINTS_0: 2, WEIGHTS_0: 3 }, indices: 1, material: 0 }] }],
    animations: [{ name: 'Idle', samplers: [{ input: 4, output: 5 }], channels: [{ sampler: 0, target: { node: 1, path: 'scale' } }] }],
    accessors: [
      { componentType: FLOAT, count: 8, type: 'VEC3', ...bounds }, { componentType: SHORT, count: 36, type: 'SCALAR' }, { componentType: BYTE, count: 8, type: 'VEC4' },
      { componentType: FLOAT, count: 8, type: 'VEC4' }, { componentType: FLOAT, count: 3, type: 'SCALAR', min: [0], max: [1] }, { componentType: FLOAT, count: 3, type: 'VEC3' },
    ].map((accessor, bufferView) => ({ bufferView, ...accessor })),
    bufferViews: parts.map(({ byteLength }) => ({ buffer: 0, byteOffset: (byteOffset += byteLength) - byteLength, byteLength })),
    buffers: [{ byteLength: parts.reduce((sum, { byteLength }) => sum + byteLength, 0) }],
  }));
  const chunk = (type: string, data: Buffer, fill: string) => {
    const body = Buffer.concat([data, Buffer.alloc(-data.length & 3, fill)]);
    const head = Buffer.alloc(8);
    head.writeUInt32LE(body.length);
    head.write(type, 4);
    return Buffer.concat([head, body]);
  };
  const body = Buffer.concat([chunk('JSON', json, ' '), chunk('BIN\0', Buffer.concat(parts), '\0')]);
  const head = Buffer.alloc(12);
  head.write('glTF');
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(12 + body.length, 8);
  return Buffer.concat([head, body]);
}
