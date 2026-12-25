import { shaderMaterial } from "@react-three/drei";
import { extend, useFrame, useThree } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";

import { setBoundaryCursorPosition } from "./editorCursorState";

// 网格着色器材质 — 在地面上绘制无限风格的网格线
const GridMaterial = shaderMaterial(
  {
    uColor: new THREE.Color("#4ade80"),
    uOpacity: 0.15,
    uGridSize: 1.0,
    uLineWidth: 0.02,
  },
  /* glsl */ `
    varying vec2 vWorldXZ;
    void main() {
      // 将局部坐标转换为世界坐标，传递 XZ 给片段着色器
      vec4 worldPos = modelMatrix * vec4(position, 1.0);
      vWorldXZ = worldPos.xz;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  /* glsl */ `
    uniform vec3 uColor;
    uniform float uOpacity;
    uniform float uGridSize;
    uniform float uLineWidth;
    varying vec2 vWorldXZ;

    void main() {
      vec2 grid = abs(fract(vWorldXZ / uGridSize - 0.5) - 0.5);
      vec2 line = smoothstep(uLineWidth, uLineWidth + 0.005, grid);
      float gridLine = 1.0 - min(line.x, line.y);

      if (gridLine < 0.01) discard;

      gl_FragColor = vec4(uColor, gridLine * uOpacity);
    }
  `,
);

extend({ GridMaterial });

interface BoundaryCursorProps {
  /** 地面Y坐标 */
  groundY: number;
}

/**
 * 边界光标组件
 * 显示网格地面 + 射线与地面交点处的光圈指示器
 */
export function BoundaryCursor({ groundY }: BoundaryCursorProps) {
  const dotRef = useRef<THREE.Mesh>(null);
  const { camera } = useThree();

  // 复用的向量对象
  const direction = useRef(new THREE.Vector3());

  // 网格大小
  const gridSize = 50;

  useFrame(() => {
    // 获取镜头朝向
    camera.getWorldDirection(direction.current);

    // 射线-地面求交: t = (groundY - origin.y) / direction.y
    const dy = direction.current.y;
    if (Math.abs(dy) < 1e-6 || dy >= 0) {
      // 射线平行于地面或朝上 — 无交点
      setBoundaryCursorPosition(null);
      if (dotRef.current) dotRef.current.visible = false;
      return;
    }

    const t = (groundY - camera.position.y) / dy;
    if (t <= 0) {
      setBoundaryCursorPosition(null);
      if (dotRef.current) dotRef.current.visible = false;
      return;
    }

    const hitX = camera.position.x + direction.current.x * t;
    const hitZ = camera.position.z + direction.current.z * t;

    setBoundaryCursorPosition({ x: hitX, z: hitZ });

    // 更新光点位置
    if (dotRef.current) {
      dotRef.current.position.set(hitX, groundY + 0.05, hitZ);
      dotRef.current.visible = true;
    }
  });

  // 静态几何体
  const gridGeometry = useMemo(() => new THREE.PlaneGeometry(gridSize, gridSize), [gridSize]);

  return (
    <>
      {/* 半透明网格地面 */}
      <mesh
        position={[0, groundY + 0.01, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        geometry={gridGeometry}
        renderOrder={990}
      >
        {/* @ts-ignore - GridMaterial is extended */}
        <gridMaterial
          transparent
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* 光点指示器 */}
      <mesh ref={dotRef} renderOrder={1000} visible={false}>
        <sphereGeometry args={[0.03, 12, 12]} />
        <meshBasicMaterial
          color="#4ade80"
          depthTest={false}
          transparent
          opacity={0.9}
        />
      </mesh>
    </>
  );
}
