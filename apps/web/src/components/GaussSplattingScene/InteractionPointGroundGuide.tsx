import { Line, shaderMaterial } from "@react-three/drei";
import { extend, useFrame } from "@react-three/fiber";
import { useRef } from "react";
import * as THREE from "three";

const GroundGuideRingMaterial = shaderMaterial(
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

extend({ GroundGuideRingMaterial });

interface InteractionPointGroundGuideProps {
  groundY?: number;
  pointPosition: [number, number, number];
  ringSize?: number;
}

export function InteractionPointGroundGuide({
  groundY,
  pointPosition,
  ringSize = 0.6,
}: InteractionPointGroundGuideProps) {
  const ringMaterialRef = useRef<THREE.ShaderMaterial>(null);
  const groundOffset = groundY !== undefined ? groundY - pointPosition[1] : null;

  useFrame((state) => {
    if (ringMaterialRef.current) {
      ringMaterialRef.current.uniforms.uTime.value = state.clock.elapsedTime;
    }
  });

  if (groundOffset === null) {
    return null;
  }

  return (
    <group position={pointPosition}>
      <Line
        color="#ffffff"
        dashSize={0.08}
        dashed
        depthTest={false}
        depthWrite={false}
        gapSize={0.06}
        lineWidth={1}
        opacity={0.4}
        points={[[0, 0, 0], [0, groundOffset, 0]]}
        renderOrder={995}
        transparent
        toneMapped={false}
      />

      <mesh
        position={[0, groundOffset + 0.01, 0]}
        raycast={() => null}
        renderOrder={994}
        rotation={[-Math.PI / 2, 0, 0]}
      >
        <planeGeometry args={[ringSize, ringSize]} />
        {/* @ts-expect-error - GroundGuideRingMaterial is extended */}
        <groundGuideRingMaterial
          ref={ringMaterialRef}
          blending={THREE.AdditiveBlending}
          depthTest={false}
          depthWrite={false}
          side={THREE.DoubleSide}
          transparent
        />
      </mesh>
    </group>
  );
}
