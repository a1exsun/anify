import { shaderMaterial } from "@react-three/drei";
import { extend, useFrame } from "@react-three/fiber";
import { CuboidCollider, RigidBody } from "@react-three/rapier";
import { useMemo, useRef } from "react";
import * as THREE from "three";

import type { Wall, WallConfig } from "./types";

// 墙面底部发光线着色器材质
const WallGlowMaterial = shaderMaterial(
  {
    uTime: 0,
    uColor: new THREE.Color("#ffffff"),
    uOpacity: 0.8,
  },
  // 顶点着色器
  /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  // 片段着色器
  /* glsl */ `
    uniform float uTime;
    uniform vec3 uColor;
    uniform float uOpacity;
    varying vec2 vUv;

    void main() {
      // UV.y = vertical across strip height (0→1), glow based on distance from center
      float dist = abs(vUv.y - 0.5) * 2.0; // 0 at center, 1 at edge
      float glow = 1.0 - smoothstep(0.0, 0.8, dist);

      // Pulse animation
      float pulse = 0.85 + 0.15 * sin(uTime * 3.0);
      float core = pow(glow, 1.5) * pulse;

      // Discard fully transparent edges
      if (core < 0.01) discard;

      gl_FragColor = vec4(uColor * (1.0 + core), core * uOpacity);
    }
  `,
);

extend({ WallGlowMaterial });

interface WallCollidersProps {
  config: WallConfig;
  /** 显示半透明调试墙面 */
  debug?: boolean;
  /** 地板范围（用于生成地板碰撞体） */
  floorSize?: [number, number];
  /** 地面Y坐标，用于调试墙面截断和发光边界 */
  groundY?: number;
}

const WALL_THICKNESS = 0.005;
const FLOOR_THICKNESS = 0.1;
const GLOW_STRIP_WIDTH = 0.3;

/** 计算墙面的几何属性 */
const calcWallGeometry = (wall: Wall, floorY: number, defaultHeight: number) => {
  const [x1, z1] = wall.start;
  const [x2, z2] = wall.end;
  const dx = x2 - x1;
  const dz = z2 - z1;

  const length = Math.sqrt(dx * dx + dz * dz);
  const height = wall.height ?? defaultHeight;

  return {
    angle: Math.atan2(dx, dz),
    height,
    length,
    position: [(x1 + x2) / 2, floorY + height / 2, (z1 + z2) / 2] as [number, number, number],
  };
};

export function WallColliders({ config, debug = false, floorSize = [100, 100], groundY }: WallCollidersProps) {
  const { defaultHeight, floorY, walls } = config;
  const glowMaterialRefs = useRef<(THREE.ShaderMaterial | null)[]>([]);

  // 预计算所有墙面的几何数据
  const wallGeometries = useMemo(
    () => walls.map((wall) => ({ id: wall.id, ...calcWallGeometry(wall, floorY, defaultHeight) })),
    [walls, floorY, defaultHeight]
  );

  // Animate glow materials
  useFrame((state) => {
    if (!debug) return;
    const t = state.clock.elapsedTime;
    for (const mat of glowMaterialRefs.current) {
      if (mat) {
        mat.uniforms.uTime.value = t;
      }
    }
  });

  return (
    <RigidBody colliders={false} type="fixed">
      <CuboidCollider
        args={[floorSize[0] / 2, FLOOR_THICKNESS, floorSize[1] / 2]}
        position={[0, floorY, 0]}
      />

      {wallGeometries.map(({ angle, height, id, length, position }, index) => {
        // Calculate truncated debug box when groundY is above floorY
        const shouldTruncate = debug && groundY !== undefined && groundY > floorY;
        const truncatedHeight = shouldTruncate ? height - (groundY! - floorY) : height;
        const truncatedCenterY = shouldTruncate ? groundY! + truncatedHeight / 2 : position[1];
        const showDebugBox = !shouldTruncate || truncatedHeight > 0;

        return (
          <group key={id}>
            <CuboidCollider
              args={[WALL_THICKNESS, height / 2, length / 2]}
              position={position}
              rotation={[0, angle, 0]}
            />
            {debug && showDebugBox && (
              <mesh
                position={[position[0], truncatedCenterY, position[2]]}
                renderOrder={999}
                rotation={[0, angle, 0]}
              >
                <boxGeometry args={[WALL_THICKNESS * 2, shouldTruncate ? truncatedHeight : height, length]} />
                <meshBasicMaterial color="#FFF" depthTest={false} opacity={0.3} transparent />
              </mesh>
            )}
            {/* Glow strip at groundY — vertical plane on wall surface */}
            {debug && groundY !== undefined && (
              <mesh
                position={[position[0], groundY, position[2]]}
                renderOrder={998}
                rotation={[0, angle + Math.PI / 2, 0]}
              >
                <planeGeometry args={[length, GLOW_STRIP_WIDTH]} />
                {/* @ts-expect-error - WallGlowMaterial is extended via shaderMaterial */}
                <wallGlowMaterial
                  ref={(el: THREE.ShaderMaterial | null) => { glowMaterialRefs.current[index] = el; }}
                  transparent
                  depthTest={false}
                  depthWrite={false}
                  side={THREE.DoubleSide}
                  blending={THREE.AdditiveBlending}
                />
              </mesh>
            )}
          </group>
        );
      })}
    </RigidBody>
  );
}
