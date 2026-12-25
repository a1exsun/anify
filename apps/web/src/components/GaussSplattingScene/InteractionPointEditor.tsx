import { shaderMaterial } from "@react-three/drei";
import { extend, useFrame, useThree } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";

import { setCursorWorldPosition } from "./editorCursorState";

// 地面光圈着色器材质（与 InteractionPointDisplay 的 GlowRingMaterial 相同）
const EditorRingMaterial = shaderMaterial(
  {
    uTime: 0,
    uColor: new THREE.Color("#ffffff"),
    uOpacity: 1.0,
    uInnerRadius: 0.7,
    uOuterRadius: 1.0,
  },
  /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  /* glsl */ `
    uniform float uTime;
    uniform vec3 uColor;
    uniform float uOpacity;
    uniform float uInnerRadius;
    uniform float uOuterRadius;
    varying vec2 vUv;

    void main() {
      vec2 center = vec2(0.5);
      float dist = distance(vUv, center) * 2.0;

      float ringCenter = (uInnerRadius + uOuterRadius) / 2.0;
      float ringWidth = (uOuterRadius - uInnerRadius) / 2.0;
      float distToRing = abs(dist - ringCenter);

      float glow = 1.0 - smoothstep(0.0, ringWidth * 1.5, distToRing);
      float pulse = 0.85 + 0.15 * sin(uTime * 3.0);
      float core = pow(glow, 1.5) * pulse;

      if (dist > uOuterRadius * 1.3 || dist < uInnerRadius * 0.7) discard;

      float finalGlow = core * uOpacity;
      gl_FragColor = vec4(uColor * (1.0 + core), finalGlow);
    }
  `,
);

extend({ EditorRingMaterial });

interface InteractionPointEditorProps {
  /** 光点相对于镜头的固定距离 */
  cursorDistance?: number;
  /** 地面Y坐标，用于垂直线和地面光圈 */
  groundY?: number;
  /** 获取当前光标位置的回调，用于外部组件读取 */
  onPositionUpdate?: (position: [number, number, number]) => void;
}

/**
 * 交互点编辑器组件
 * 在配置模式下显示一个跟随镜头的白色光点，
 * 并从光点垂直连线到地面，地面上显示荧光光圈
 */
export function InteractionPointEditor({
  cursorDistance = 1.5,
  groundY = 0,
  onPositionUpdate,
}: InteractionPointEditorProps) {
  const meshRef = useRef<THREE.Mesh>(null);
  const lineRef = useRef<THREE.Mesh>(null);
  const ringRef = useRef<THREE.Mesh>(null);
  const ringMaterialRef = useRef<THREE.ShaderMaterial>(null);
  const { camera } = useThree();

  // 复用的向量对象，避免每帧分配
  const direction = useRef(new THREE.Vector3());
  const position = useRef(new THREE.Vector3());

  // 垂直线的基础高度为1，通过 scale.y 动态调整
  const lineGeometry = useMemo(() => new THREE.BoxGeometry(0.003, 1, 0.003), []);

  useFrame((state) => {
    if (!meshRef.current) return;

    // 获取镜头朝向
    camera.getWorldDirection(direction.current);

    // 计算光点位置：镜头位置 + 朝向 * 距离
    position.current
      .copy(camera.position)
      .add(direction.current.multiplyScalar(cursorDistance));

    // 更新光点位置
    meshRef.current.position.copy(position.current);

    // 更新垂直线：从光点到地面
    if (lineRef.current) {
      const height = position.current.y - groundY;
      const absHeight = Math.abs(height);
      const midY = (position.current.y + groundY) / 2;
      lineRef.current.position.set(position.current.x, midY, position.current.z);
      lineRef.current.scale.y = absHeight > 0.01 ? absHeight : 0.01;
    }

    // 更新地面光圈位置
    if (ringRef.current) {
      ringRef.current.position.set(position.current.x, groundY + 0.01, position.current.z);
    }

    // 更新光圈脉冲动画
    if (ringMaterialRef.current) {
      ringMaterialRef.current.uniforms.uTime.value = state.clock.elapsedTime;
    }

    // 更新模块级状态
    const currentCursorPosition: [number, number, number] = [
      position.current.x,
      position.current.y,
      position.current.z,
    ];
    setCursorWorldPosition(currentCursorPosition);

    // 回调通知
    onPositionUpdate?.(currentCursorPosition);
  });

  return (
    <>
      {/* 光标球体 */}
      <mesh ref={meshRef} renderOrder={1000}>
        <sphereGeometry args={[0.08, 16, 16]} />
        <meshBasicMaterial
          color="#ffffff"
          depthTest={false}
          transparent
          opacity={0.9}
        />
      </mesh>

      {/* 垂直连线（从光标到地面） */}
      <mesh ref={lineRef} geometry={lineGeometry} renderOrder={999}>
        <meshBasicMaterial
          color="#ffffff"
          depthTest={false}
          transparent
          opacity={0.35}
        />
      </mesh>

      {/* 地面光圈 */}
      <mesh
        ref={ringRef}
        rotation={[-Math.PI / 2, 0, 0]}
        renderOrder={998}
        raycast={() => null}
      >
        <planeGeometry args={[0.6, 0.6]} />
        {/* @ts-expect-error - EditorRingMaterial is extended */}
        <editorRingMaterial
          ref={ringMaterialRef}
          transparent
          depthTest={false}
          depthWrite={false}
          side={THREE.DoubleSide}
          blending={THREE.AdditiveBlending}
        />
      </mesh>
    </>
  );
}
