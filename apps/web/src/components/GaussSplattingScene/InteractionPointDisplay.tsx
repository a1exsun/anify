import { Billboard, Html, useTexture } from "@react-three/drei";
import { extend, type ThreeEvent, useFrame, useThree } from "@react-three/fiber";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAppI18n } from "@/i18n/useAppI18n";
import * as THREE from "three";
import { shaderMaterial } from "@react-three/drei";

// 荧光发光点着色器材质
const GlowPointMaterial = shaderMaterial(
  {
    uTime: 0,
    uColor: new THREE.Color("#ffffff"),
    uOpacity: 1.0,
    uGlowIntensity: 1.0,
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
    uniform float uGlowIntensity;
    varying vec2 vUv;

    void main() {
      // 计算到中心的距离
      vec2 center = vec2(0.5);
      float dist = distance(vUv, center) * 2.0;

      // 创建柔和的发光效果
      float glow = 1.0 - smoothstep(0.0, 1.0, dist);

      // 添加脉冲动画
      float pulse = 0.8 + 0.2 * sin(uTime * 3.0);

      // 核心更亮，边缘渐变
      float core = pow(glow, 2.0) * pulse;
      float outer = pow(glow, 0.5) * 0.5;

      float finalGlow = (core + outer) * uGlowIntensity;

      // 边缘完全透明
      if (dist > 1.0) discard;

      gl_FragColor = vec4(uColor * (1.0 + core * 2.0), finalGlow * uOpacity);
    }
  `,
);

// 荧光光圈着色器材质（用于图片底部）
const GlowRingMaterial = shaderMaterial(
  {
    uTime: 0,
    uColor: new THREE.Color("#ffffff"),
    uOpacity: 1.0,
    uInnerRadius: 0.7, // 内半径比例 (0-1)
    uOuterRadius: 1.0, // 外半径比例 (0-1)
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
    uniform float uInnerRadius;
    uniform float uOuterRadius;
    varying vec2 vUv;

    void main() {
      // 计算到中心的距离
      vec2 center = vec2(0.5);
      float dist = distance(vUv, center) * 2.0;

      // 计算环的中心位置和宽度
      float ringCenter = (uInnerRadius + uOuterRadius) / 2.0;
      float ringWidth = (uOuterRadius - uInnerRadius) / 2.0;

      // 计算到环中心的距离
      float distToRing = abs(dist - ringCenter);

      // 创建柔和的环形发光
      float glow = 1.0 - smoothstep(0.0, ringWidth * 1.5, distToRing);

      // 添加脉冲动画
      float pulse = 0.85 + 0.15 * sin(uTime * 3.0);

      // 核心更亮，边缘渐变
      float core = pow(glow, 1.5) * pulse;

      // 边缘完全透明
      if (dist > uOuterRadius * 1.3 || dist < uInnerRadius * 0.7) discard;

      float finalGlow = core * uOpacity;

      gl_FragColor = vec4(uColor * (1.0 + core), finalGlow);
    }
  `,
);

const PortraitImpactMaterial = shaderMaterial(
  {
    uColor: new THREE.Color("#ffffff"),
    uIntensity: 0,
    uOpacity: 0,
    uProgress: 1,
    uTime: 0,
  },
  /* glsl */ `
    varying vec2 vUv;

    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  /* glsl */ `
    uniform vec3 uColor;
    uniform float uIntensity;
    uniform float uOpacity;
    uniform float uProgress;
    uniform float uTime;
    varying vec2 vUv;

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
    }

    float streak(vec2 uv, float offset, float slope, float width) {
      float dist = abs((uv.y - offset) - (uv.x - 0.5) * slope);
      return 1.0 - smoothstep(width, width + 0.055, dist);
    }

    void main() {
      float progress = clamp(uProgress, 0.0, 1.0);
      float life = 1.0 - progress;
      float intensity = max(0.0, uIntensity);

      float s1 = streak(vUv, 0.18 + progress * 0.25, 0.72, 0.018 + progress * 0.01);
      float s2 = streak(vUv, 0.48 - progress * 0.12, -0.58, 0.026);
      float s3 = streak(vUv, 0.73 - progress * 0.18, 0.44, 0.02);

      float centerGlow = exp(-distance(vUv, vec2(0.5)) * 10.0) * (0.65 + 0.35 * sin(uTime * 28.0));
      float tear = max(s1 * 1.15, max(s2 * 0.9, s3 * 0.75));
      float grain = 0.82 + hash(floor(vUv * vec2(18.0, 28.0)) + floor(uTime * 14.0)) * 0.32;

      float alpha = (tear + centerGlow * 0.6) * life * intensity * uOpacity * grain;
      if (alpha < 0.02) {
        discard;
      }

      vec3 color = uColor * (1.15 + tear * 0.85 + centerGlow * 1.35);
      gl_FragColor = vec4(color, min(alpha, 0.95));
    }
  `,
);

extend({ GlowPointMaterial, GlowRingMaterial, PortraitImpactMaterial });

import type {
  InteractionPoint,
  InteractionPointDisplayType,
  InteractionPointStatusDisplayMode,
  InteractionPointSvgIcon,
  WallConfig,
} from "./types";
import { InteractionPointGroundGuide } from "./InteractionPointGroundGuide";
import { isInteractionPointOccluded } from "./interactionVisibility";

interface SinglePointProps {
  allyReferencePoints: InteractionPoint[];
  /** 地面Y坐标，用于光圈位置 */
  groundY?: number;
  /** 交互触发的最大角度（度） */
  maxAngle: number;
  /** 交互回调 — stable reference: (pointId, point) => void */
  onInteract?: (pointId: string, point: InteractionPoint) => void;
  point: InteractionPoint;
  /** 交互触发的最大距离 */
  triggerDistance: number;
  /** 可选的墙配置，用于遮挡判定 */
  wallConfig?: WallConfig;
}

const SHOW_PORTRAIT_HIT_AREA_DEBUG = false;

function getBarPercent(current: number, max: number): number {
  if (max <= 0) return 0;
  return Math.max(0, Math.min(100, (current / max) * 100));
}

function hasImageUrl(imageUrl?: string): imageUrl is string {
  return typeof imageUrl === "string" && imageUrl.trim().length > 0;
}

/**
 * 带图片的交互点组件（Billboard 始终面向相机）
 */
function ImageInteractionPoint({
  allyReferencePoints,
  groundY,
  maxAngle,
  onInteract,
  point,
  triggerDistance,
  wallConfig,
}: SinglePointProps) {
  const { t } = useAppI18n();
  const groupRef = useRef<THREE.Group>(null);
  const ringMaterialRef = useRef<THREE.ShaderMaterial>(null);
  const { camera } = useThree();
  const [canInteract, setCanInteract] = useState(false);
  const [isOccluded, setIsOccluded] = useState(false);
  const wasInteractableRef = useRef(false);
  const wasOccludedRef = useRef(false);

  // 加载图片纹理
  const texture = useTexture(point.imageUrl!);

  // 计算图片尺寸（保持纵横比，基础高度1米，可选缩放）
  const dimensions = useMemo(() => {
    const scale = point.imageScale ?? 1;
    const baseHeight = 1 * scale;
    const img = texture.image as { width?: number; height?: number } | undefined;
    const aspectRatio = img?.width && img?.height ? img.width / img.height : 1;
    // 光圈的平面尺寸（需要足够大以容纳发光效果）
    const ringSize = 0.5 * scale;
    return { height: baseHeight, ringSize, width: baseHeight * aspectRatio };
  }, [texture, point.imageScale]);
  const portraitHitArea = useMemo(() => ({
    height: dimensions.height * 0.45,
    width: dimensions.width * 0.42,
    yOffset: dimensions.height * 0.02,
  }), [dimensions.height, dimensions.width]);
  const status = point.status;
  const statusDisplayMode: InteractionPointStatusDisplayMode = point.statusDisplayMode ?? "full";
  const hpPercent = status ? getBarPercent(status.hp.current, status.hp.max) : 0;
  const mpPercent = status ? getBarPercent(status.mp.current, status.mp.max) : 0;
  const stateBadgeLabel = status?.stateIcon ?? "•";
  const statusAvatarUrl = hasImageUrl(status?.avatarUrl) ? status.avatarUrl : undefined;
  const baseStatusPanelYOffset = 0.8;
  const statusDistanceCompensation = 0.04;
  const statusHtmlRef = useRef<THREE.Group>(null);
  const isAllyPortrait = point.statusDistanceGroup === "ally";
  const avatarAccentColor = isAllyPortrait ? "rgba(110, 231, 183, 0.56)" : "rgba(252, 165, 165, 0.56)";
  const avatarBackground = isAllyPortrait ? "rgba(110, 231, 183, 0.18)" : "rgba(252, 165, 165, 0.18)";
  const portraitMaterialRef = useRef<THREE.MeshBasicMaterial>(null);
  const impactMaterialRef = useRef<THREE.ShaderMaterial>(null);
  const particleMeshRefs = useRef<Array<THREE.Mesh | null>>([]);
  const particleMaterialRefs = useRef<Array<THREE.MeshBasicMaterial | null>>([]);
  const impactStateRef = useRef({
    active: false,
    durationMs: 460,
    intensity: 1,
    seed: Math.random() * Math.PI * 2,
    startedAtMs: 0,
  });
  const lastHitVersionRef = useRef(point.hitEffect?.version ?? 0);
  const activePortraitColor = useMemo(() => new THREE.Color("#ffffff"), []);
  const inactivePortraitColor = useMemo(() => new THREE.Color("#888888"), []);
  const disabledPortraitColor = useMemo(() => new THREE.Color("#3f3f46"), []);
  const portraitFlashColor = useMemo(
    () => new THREE.Color(isAllyPortrait ? "#dcfce7" : "#ffe4e6"),
    [isAllyPortrait],
  );
  const impactColor = useMemo(
    () => new THREE.Color(isAllyPortrait ? "#6ee7b7" : "#fb7185"),
    [isAllyPortrait],
  );
  const impactParticleSeeds = useMemo(
    () => Array.from({ length: 9 }, (_, index) => ({
      angle: (Math.PI * 2 * index) / 9 + (index % 2 === 0 ? 0.18 : -0.14),
      drift: 0.08 + (index % 4) * 0.017,
      height: -0.06 + (index % 3) * 0.075,
      scale: 0.04 + (index % 3) * 0.014,
      spin: (index % 2 === 0 ? 1 : -1) * (1.4 + index * 0.12),
    })),
    [],
  );

  // 复用的向量对象
  const toPoint = useRef(new THREE.Vector3());
  const allyToCamera = useRef(new THREE.Vector3());
  const cameraDir = useRef(new THREE.Vector3());
  const triggerDistanceSq = triggerDistance * triggerDistance;
  const isDisabled = point.disabled === true;

  useFrame((state) => {
    if (!groupRef.current) return;

    // 更新光圈材质的时间
    if (ringMaterialRef.current) {
      ringMaterialRef.current.uniforms.uTime.value = state.clock.elapsedTime;
    }

    const nowOccluded = isInteractionPointOccluded(camera.position, point.position, wallConfig);

    if (nowOccluded !== wasOccludedRef.current) {
      wasOccludedRef.current = nowOccluded;
      setIsOccluded(nowOccluded);
    }

    if (nowOccluded) {
      if (wasInteractableRef.current) {
        wasInteractableRef.current = false;
        setCanInteract(false);
      }
      return;
    }

    // 计算从相机到光点的向量
    toPoint.current.set(
      point.position[0] - camera.position.x,
      point.position[1] - camera.position.y,
      point.position[2] - camera.position.z,
    );

    // Early exit: skip angle calc if too far (lengthSq avoids sqrt)
    const distanceSq = toPoint.current.lengthSq();
    let nowInteractable = false;

    if (!isDisabled && distanceSq < triggerDistanceSq) {
      // 获取相机朝向
      camera.getWorldDirection(cameraDir.current);
      // 计算角度（弧度转度）
      const angle = cameraDir.current.angleTo(toPoint.current.normalize());
      const angleInDegrees = THREE.MathUtils.radToDeg(angle);
      nowInteractable = angleInDegrees < maxAngle;
    }

    if (nowInteractable !== wasInteractableRef.current) {
      wasInteractableRef.current = nowInteractable;
      setCanInteract(nowInteractable);
    }

    if (statusHtmlRef.current) {
      let extraOffset = 0;

      if (!isAllyPortrait && allyReferencePoints.length > 0) {
        const dist = Math.sqrt(distanceSq);
        let nearestAllyDistance = Number.POSITIVE_INFINITY;

        for (const allyPoint of allyReferencePoints) {
          allyToCamera.current.set(
            allyPoint.position[0] - camera.position.x,
            allyPoint.position[1] - camera.position.y,
            allyPoint.position[2] - camera.position.z,
          );
          nearestAllyDistance = Math.min(nearestAllyDistance, allyToCamera.current.length());
        }

        extraOffset = Math.max(0, dist - nearestAllyDistance) * statusDistanceCompensation;
      }

      statusHtmlRef.current.position.y = baseStatusPanelYOffset + extraOffset;
    }
  });

  // E 键交互
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isDisabled && !point.disableKeyboardInteract && e.code === "KeyE" && canInteract) {
        onInteract?.(point.id, point);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [canInteract, isDisabled, onInteract, point]);

  // 立绘 mesh 的 ref，用于柱面 Billboard（仅绕 Y 轴旋转）
  const meshRef = useRef<THREE.Mesh>(null);

  useEffect(() => {
    const nextVersion = point.hitEffect?.version ?? 0;
    if (nextVersion <= lastHitVersionRef.current) {
      return;
    }
    lastHitVersionRef.current = nextVersion;
    impactStateRef.current = {
      active: true,
      durationMs: 420,
      intensity: THREE.MathUtils.clamp(point.hitEffect?.intensity ?? 1, 0.6, 2.2),
      seed: Math.random() * Math.PI * 2,
      startedAtMs: performance.now(),
    };
  }, [point.hitEffect?.intensity, point.hitEffect?.version]);

  useFrame((state) => {
    if (!meshRef.current || isOccluded) return;
    // 只取 XZ 平面方向，让立绘始终竖直朝向相机
    const dx = camera.position.x - point.position[0];
    const dz = camera.position.z - point.position[2];
    meshRef.current.rotation.y = Math.atan2(dx, dz);

    const baseFloatY = isAllyPortrait
      ? (1 - Math.cos(state.clock.elapsedTime * Math.PI / 2)) * 0.025
      : 0;
    let offsetX = 0;
    let offsetY = baseFloatY;
    let offsetZ = 0;

    const impact = impactStateRef.current;
    if (impact.active) {
      const progress = THREE.MathUtils.clamp(
        (performance.now() - impact.startedAtMs) / impact.durationMs,
        0,
        1,
      );
      const life = 1 - progress;
      const burst = Math.sin(progress * 24 + impact.seed) * life * impact.intensity;

      offsetX += Math.sin(progress * 58 + impact.seed * 0.7) * 0.055 * life * impact.intensity;
      offsetY += Math.cos(progress * 34 + impact.seed * 1.2) * 0.024 * life * impact.intensity;
      offsetZ += Math.sin(progress * 18 + impact.seed * 1.9) * 0.01 * life;

      if (impactMaterialRef.current) {
        impactMaterialRef.current.uniforms.uColor.value = impactColor;
        impactMaterialRef.current.uniforms.uIntensity.value = impact.intensity;
        impactMaterialRef.current.uniforms.uOpacity.value = life;
        impactMaterialRef.current.uniforms.uProgress.value = progress;
        impactMaterialRef.current.uniforms.uTime.value = state.clock.elapsedTime;
      }

      particleMeshRefs.current.forEach((mesh, index) => {
        const material = particleMaterialRefs.current[index];
        const seed = impactParticleSeeds[index];
        if (!mesh || !material || !seed) return;
        const radial = (0.08 + seed.drift * 0.9) * impact.intensity * progress;
        mesh.visible = true;
        mesh.position.set(
          Math.cos(seed.angle + impact.seed * 0.2) * radial,
          seed.height * (0.45 + progress * 0.85) + Math.sin(progress * 10 + index) * 0.01,
          0.018 + progress * 0.03 + index * 0.0008,
        );
        mesh.rotation.z = progress * seed.spin * Math.PI + impact.seed * 0.25;
        mesh.scale.setScalar(seed.scale * (0.9 + burst * 0.3 + progress * 1.8));
        material.opacity = life * 0.8;
      });

      if (progress >= 1) {
        impact.active = false;
      }
    } else {
      if (impactMaterialRef.current) {
        impactMaterialRef.current.uniforms.uOpacity.value = 0;
        impactMaterialRef.current.uniforms.uProgress.value = 1;
      }
      particleMeshRefs.current.forEach((mesh, index) => {
        const material = particleMaterialRefs.current[index];
        if (mesh) {
          mesh.visible = false;
        }
        if (material) {
          material.opacity = 0;
        }
      });
    }

    meshRef.current.position.set(offsetX, offsetY, offsetZ);
    meshRef.current.scale.set(1, 1, 1);
    meshRef.current.rotation.z = 0;

    if (portraitMaterialRef.current) {
      const baseColor = isDisabled
        ? disabledPortraitColor
        : canInteract
          ? activePortraitColor
          : inactivePortraitColor;
      portraitMaterialRef.current.color.copy(baseColor);
      portraitMaterialRef.current.opacity = 1;
      if (impact.active) {
        const progress = THREE.MathUtils.clamp(
          (performance.now() - impact.startedAtMs) / impact.durationMs,
          0,
          1,
        );
        const flashMix = (1 - progress) * 0.9;
        portraitMaterialRef.current.color.lerp(portraitFlashColor, flashMix);
      }
    }

    if (isAllyPortrait) {
      // 盟友保留轻微呼吸浮动，受击时叠加短促的扰动。
      meshRef.current.position.y = offsetY;
    }
  });

  const handlePortraitClick = useCallback((event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation();
    if (isDisabled) return;
    onInteract?.(point.id, point);
  }, [isDisabled, onInteract, point]);

  return (
    <group ref={groupRef} position={point.position} visible={!isOccluded}>
      {/* 柱面 Billboard：仅绕 Y 轴旋转朝向相机，立绘保持竖直 */}
      <mesh
        ref={meshRef}
        renderOrder={999}
        raycast={() => null}
      >
        <planeGeometry args={[dimensions.width, dimensions.height]} />
        <meshBasicMaterial
          ref={portraitMaterialRef}
          map={texture}
          transparent
          alphaTest={0.5}
          side={THREE.DoubleSide}
          depthTest={false}
          toneMapped={false}
          opacity={1}
          color={isDisabled ? "#3f3f46" : canInteract ? "#ffffff" : "#888888"}
        />
        <mesh
          position={[0, 0, 0.012]}
          renderOrder={1000}
          raycast={() => null}
        >
          <planeGeometry args={[dimensions.width * 1.04, dimensions.height * 1.02]} />
          {/* @ts-expect-error - PortraitImpactMaterial is extended */}
          <portraitImpactMaterial
            ref={impactMaterialRef}
            transparent
            depthTest={false}
            depthWrite={false}
            side={THREE.DoubleSide}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
        {impactParticleSeeds.map((seed, index) => (
          <mesh
            key={`${point.id}-impact-${index}`}
            position={[0, seed.height * 0.4, 0.02]}
            renderOrder={1001 + index}
            raycast={() => null}
            visible={false}
            ref={(node) => {
              particleMeshRefs.current[index] = node;
            }}
          >
            <planeGeometry args={[seed.scale, seed.scale * 1.8]} />
            <meshBasicMaterial
              ref={(material) => {
                particleMaterialRefs.current[index] = material;
              }}
              color={impactColor}
              transparent
              opacity={0}
              depthTest={false}
              depthWrite={false}
              side={THREE.DoubleSide}
              blending={THREE.AdditiveBlending}
              toneMapped={false}
            />
          </mesh>
        ))}
      </mesh>
      <mesh
        position={[0, portraitHitArea.yOffset, 0.002]}
        renderOrder={1000}
        onClick={handlePortraitClick}
      >
        <planeGeometry args={[portraitHitArea.width, portraitHitArea.height]} />
        <meshBasicMaterial
          transparent
          opacity={SHOW_PORTRAIT_HIT_AREA_DEBUG ? 0.35 : 0.001}
          color={SHOW_PORTRAIT_HIT_AREA_DEBUG ? "#ff2d2d" : "#ffffff"}
          side={THREE.DoubleSide}
          depthTest={false}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      {/* 可交互时在脚下显示荧光光圈 */}
      {canInteract && (
        <mesh
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0, groundY !== undefined ? groundY - point.position[1] + 0.01 : -dimensions.height / 2 + 0.01, 0]}
          renderOrder={998}
          raycast={() => null}
        >
          <planeGeometry args={[dimensions.ringSize, dimensions.ringSize]} />
          {/* @ts-expect-error - GlowRingMaterial is extended */}
          <glowRingMaterial
            ref={ringMaterialRef}
            transparent
            depthTest={false}
            depthWrite={false}
            side={THREE.DoubleSide}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
      )}
      {status && (
        <group ref={statusHtmlRef} position={[0, baseStatusPanelYOffset, 0]}>
        <Html
          center
          style={{ pointerEvents: "none" }}
        >
          <div
            className="text-base"
            style={{
              width: statusDisplayMode === "full" ? "160px" : "112px",
              padding: "2px 4px",
              color: "#f5f8ff",
              lineHeight: 1.15,
              opacity: isDisabled ? 0.58 : 1,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "4px", gap: "4px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "4px", minWidth: 0 }}>
                <div
                  style={{
                    position: "relative",
                    width: "18px",
                    height: "18px",
                    flexShrink: 0,
                  }}
                >
                  <div
                    style={{
                      width: "18px",
                      height: "18px",
                      borderRadius: "999px",
                      overflow: "hidden",
                      border: `1.5px solid ${avatarAccentColor}`,
                      background: avatarBackground,
                      boxShadow: "0 4px 10px rgba(0,0,0,0.22)",
                    }}
                  >
                    {statusAvatarUrl ? (
                      <img
                        alt={status.name}
                        src={statusAvatarUrl}
                        style={{
                          width: "100%",
                          height: "100%",
                          objectFit: "cover",
                          objectPosition: "center top",
                          transform: "scale(2.8)",
                          transformOrigin: "center top",
                        }}
                      />
                    ) : (
                      <span className="flex h-full w-full items-center justify-center text-base font-bold text-white/75">
                        {status.name.trim().charAt(0).toUpperCase() || "?"}
                      </span>
                    )}
                  </div>
                </div>
                <span
                  className="text-base"
                  style={{
                    fontWeight: 700,
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  {status.name}
                </span>
              </div>
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: statusDisplayMode === "full" ? "4px" : 0,
                  minWidth: statusDisplayMode === "full" ? "auto" : undefined,
                  padding: statusDisplayMode === "full" ? "2px 8px" : 0,
                  borderRadius: "999px",
                  background: statusDisplayMode === "full" ? "rgba(15, 23, 42, 0.72)" : "transparent",
                  border: statusDisplayMode === "full" ? "1px solid rgba(138, 247, 214, 0.3)" : "none",
                  color: "#8af7d6",
                  whiteSpace: "nowrap",
                  boxShadow: statusDisplayMode === "full" ? "0 4px 10px rgba(0,0,0,0.2)" : "none",
                }}
              >
                <span className="text-base" style={{ lineHeight: 1 }}>{stateBadgeLabel}</span>
                {statusDisplayMode === "full" && <span>{status.state}</span>}
              </span>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "3px", color: "rgba(255,255,255,0.72)" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                {statusDisplayMode === "full" && <span style={{ width: "16px" }}>{t("status.hp")}</span>}
                {statusDisplayMode === "full" && <span style={{ width: "44px", textAlign: "right" }}>{status.hp.current}/{status.hp.max}</span>}
                <div style={{ flex: 1, height: "4px", borderRadius: "999px", background: "rgba(255,255,255,0.14)", overflow: "hidden" }}>
                  <div style={{ width: `${hpPercent}%`, height: "100%", background: "linear-gradient(90deg, #ef4444, #fca5a5)" }} />
                </div>
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                {statusDisplayMode === "full" && <span style={{ width: "16px" }}>{t("status.mp")}</span>}
                {statusDisplayMode === "full" && <span style={{ width: "44px", textAlign: "right" }}>{status.mp.current}/{status.mp.max}</span>}
                <div style={{ flex: 1, height: "4px", borderRadius: "999px", background: "rgba(255,255,255,0.14)", overflow: "hidden" }}>
                  <div style={{ width: `${mpPercent}%`, height: "100%", background: "linear-gradient(90deg, #3b82f6, #93c5fd)" }} />
                </div>
              </div>
            </div>
          </div>
        </Html>
        </group>
      )}
    </group>
  );
}

/**
 * 简单光点交互点组件（无图片）- 荧光发光效果
 */
function SimpleInteractionPoint({
  maxAngle,
  onInteract,
  point,
  triggerDistance,
  wallConfig,
}: SinglePointProps) {
  const materialRef = useRef<THREE.ShaderMaterial>(null);
  const groupRef = useRef<THREE.Group>(null);
  const { camera } = useThree();
  const [canInteract, setCanInteract] = useState(false);
  const [isOccluded, setIsOccluded] = useState(false);
  const wasInteractableRef = useRef(false);
  const wasOccludedRef = useRef(false);

  // 复用的向量对象
  const toPoint = useRef(new THREE.Vector3());
  const cameraDir = useRef(new THREE.Vector3());
  const triggerDistanceSq = triggerDistance * triggerDistance;

  // 颜色配置
  const activeColor = useMemo(() => new THREE.Color("#ffffff"), []);
  const inactiveColor = useMemo(() => new THREE.Color("#aaaaaa"), []);

  useFrame((state) => {
    if (!groupRef.current || !materialRef.current) return;

    // 更新时间 uniform (drives pulse animation)
    materialRef.current.uniforms.uTime.value = state.clock.elapsedTime;

    const nowOccluded = isInteractionPointOccluded(camera.position, point.position, wallConfig);

    if (nowOccluded !== wasOccludedRef.current) {
      wasOccludedRef.current = nowOccluded;
      setIsOccluded(nowOccluded);
    }

    if (nowOccluded) {
      if (wasInteractableRef.current) {
        wasInteractableRef.current = false;
        materialRef.current.uniforms.uColor.value = inactiveColor;
        materialRef.current.uniforms.uGlowIntensity.value = 0.8;
        materialRef.current.uniforms.uOpacity.value = 0.7;
        setCanInteract(false);
      }
      return;
    }

    // 计算从相机到光点的向量
    toPoint.current.set(
      point.position[0] - camera.position.x,
      point.position[1] - camera.position.y,
      point.position[2] - camera.position.z,
    );

    // Early exit: skip angle calc if too far (lengthSq avoids sqrt)
    const distanceSq = toPoint.current.lengthSq();
    let nowInteractable = false;

    if (distanceSq < triggerDistanceSq) {
      // 获取相机朝向
      camera.getWorldDirection(cameraDir.current);
      // 计算角度（弧度转度）
      const angle = cameraDir.current.angleTo(toPoint.current.normalize());
      const angleInDegrees = THREE.MathUtils.radToDeg(angle);
      nowInteractable = angleInDegrees < maxAngle;
    }

    // 仅在交互状态切换时更新材质 uniforms
    if (nowInteractable !== wasInteractableRef.current) {
      wasInteractableRef.current = nowInteractable;
      if (nowInteractable) {
        materialRef.current.uniforms.uColor.value = activeColor;
        materialRef.current.uniforms.uGlowIntensity.value = 1.5;
        materialRef.current.uniforms.uOpacity.value = 1.0;
      } else {
        materialRef.current.uniforms.uColor.value = inactiveColor;
        materialRef.current.uniforms.uGlowIntensity.value = 0.8;
        materialRef.current.uniforms.uOpacity.value = 0.7;
      }
      setCanInteract(nowInteractable);
    }
  });

  // E 键交互
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!point.disableKeyboardInteract && e.code === "KeyE" && canInteract) {
        onInteract?.(point.id, point);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [canInteract, onInteract, point]);

  return (
    <group ref={groupRef} position={point.position} visible={!isOccluded}>
      {/* Billboard 让发光点始终面向相机 */}
      <Billboard follow lockX={false} lockY={false} lockZ={false}>
        <mesh
          renderOrder={999}
          raycast={() => null}
        >
          <planeGeometry args={[0.3, 0.3]} />
          {/* @ts-expect-error - GlowPointMaterial is extended */}
          <glowPointMaterial
            ref={materialRef}
            transparent
            depthTest={false}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
      </Billboard>
    </group>
  );
}

const ICON_SVG_MAP: Record<InteractionPointSvgIcon, string> = {
  door: '/assets/icons/interaction-points/door.svg',
  map: '/assets/icons/interaction-points/map.svg',
  treasure: '/assets/icons/interaction-points/treasure.svg',
  adventure: '/assets/icons/interaction-points/adventure.svg',
};

const ICON_GLOW_COLOR_MAP: Record<InteractionPointSvgIcon, string> = {
  door: '#4fc3f7',       // 浅蓝
  map: '#81c784',        // 柔绿
  treasure: '#ffd54f',   // 金黄
  adventure: '#ff8a65',  // 橙色
};

interface IconPointProps extends SinglePointProps {
  svgIcon: InteractionPointSvgIcon;
}

/**
 * SVG 图标交互点组件（Billboard + 浮动动画）
 */
function IconInteractionPoint({
  svgIcon,
  maxAngle,
  onInteract,
  point,
  triggerDistance,
  wallConfig,
}: IconPointProps) {
  const svgPath = ICON_SVG_MAP[svgIcon];
  const texture = useTexture(svgPath);

  const groupRef = useRef<THREE.Group>(null);
  const meshRef = useRef<THREE.Mesh>(null);
  const glowMeshRef = useRef<THREE.Mesh>(null);
  const glowMaterialRef = useRef<THREE.ShaderMaterial>(null);
  const { camera } = useThree();
  const [canInteract, setCanInteract] = useState(false);
  const [isOccluded, setIsOccluded] = useState(false);
  const wasInteractableRef = useRef(false);
  const wasOccludedRef = useRef(false);

  const glowColor = useMemo(() => new THREE.Color(ICON_GLOW_COLOR_MAP[svgIcon]), [svgIcon]);

  const toPoint = useRef(new THREE.Vector3());
  const cameraDir = useRef(new THREE.Vector3());
  const triggerDistanceSq = triggerDistance * triggerDistance;

  useFrame((state) => {
    if (!groupRef.current) return;

    const t = state.clock.elapsedTime;

    const nowOccluded = isInteractionPointOccluded(camera.position, point.position, wallConfig);

    if (nowOccluded !== wasOccludedRef.current) {
      wasOccludedRef.current = nowOccluded;
      setIsOccluded(nowOccluded);
    }

    if (nowOccluded) {
      if (wasInteractableRef.current) {
        wasInteractableRef.current = false;
        if (glowMaterialRef.current) {
          glowMaterialRef.current.uniforms.uGlowIntensity.value = 0.9;
          glowMaterialRef.current.uniforms.uOpacity.value = 0.6;
        }
        setCanInteract(false);
      }
      return;
    }

    // 浮动动画：Y 轴 ±0.05m（图标和泛光同步）
    const floatY = Math.sin(t * 2) * 0.05;
    if (meshRef.current) {
      meshRef.current.position.y = floatY;
    }
    if (glowMeshRef.current) {
      glowMeshRef.current.position.y = floatY;
    }

    // 更新泛光材质时间 (drives pulse animation)
    if (glowMaterialRef.current) {
      glowMaterialRef.current.uniforms.uTime.value = t;
    }

    // 距离+角度判断 (lengthSq avoids sqrt, early exit if too far)
    toPoint.current.set(
      point.position[0] - camera.position.x,
      point.position[1] - camera.position.y,
      point.position[2] - camera.position.z,
    );

    const distanceSq = toPoint.current.lengthSq();
    let nowInteractable = false;

    if (distanceSq < triggerDistanceSq) {
      camera.getWorldDirection(cameraDir.current);
      const angle = cameraDir.current.angleTo(toPoint.current.normalize());
      const angleInDegrees = THREE.MathUtils.radToDeg(angle);
      nowInteractable = angleInDegrees < maxAngle;
    }

    // 仅在交互状态切换时更新泛光 uniforms
    if (nowInteractable !== wasInteractableRef.current) {
      wasInteractableRef.current = nowInteractable;
      if (glowMaterialRef.current) {
        glowMaterialRef.current.uniforms.uGlowIntensity.value = nowInteractable ? 1.8 : 0.9;
        glowMaterialRef.current.uniforms.uOpacity.value = nowInteractable ? 1.0 : 0.6;
      }
      setCanInteract(nowInteractable);
    }
  });

  // E 键交互
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!point.disableKeyboardInteract && e.code === "KeyE" && canInteract) {
        onInteract?.(point.id, point);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [canInteract, onInteract, point]);

  const emojiSize = 0.15;
  const glowSize = emojiSize * 3;

  return (
    <group ref={groupRef} position={point.position} visible={!isOccluded}>
      <Billboard follow lockX={false} lockY={false} lockZ={false}>
        {/* 泛光层（在图标后面） */}
        <mesh
          ref={glowMeshRef}
          renderOrder={998}
          raycast={() => null}
        >
          <planeGeometry args={[glowSize, glowSize]} />
          {/* @ts-expect-error - GlowPointMaterial is extended */}
          <glowPointMaterial
            ref={glowMaterialRef}
            transparent
            depthTest={false}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
            uColor={glowColor}
            uGlowIntensity={0.9}
            uOpacity={0.6}
          />
        </mesh>
        {/* 图标层 */}
        <mesh
          ref={meshRef}
          renderOrder={999}
          raycast={() => null}
        >
          <planeGeometry args={[emojiSize, emojiSize]} />
          <meshBasicMaterial
            map={texture}
            transparent
            depthTest={false}
            toneMapped={false}
            color={canInteract ? "#ffffff" : "#aaaaaa"}
          />
        </mesh>
      </Billboard>
    </group>
  );
}

/**
 * 单个交互点组件（根据 displayType 选择渲染方式）
 * 未声明 displayType 时一律走发光球体（default），portrait/navigation/treasure 需显式声明
 * React.memo prevents re-renders when parent re-renders with same props
 */
const SingleInteractionPoint = React.memo(function SingleInteractionPoint(props: SinglePointProps) {
  const displayType: InteractionPointDisplayType = props.point.displayType ?? 'default';

  switch (displayType) {
    case 'portrait':
      return hasImageUrl(props.point.imageUrl)
        ? <ImageInteractionPoint {...props} />
        : <SimpleInteractionPoint {...props} />;
    case 'icon':
      return <IconInteractionPoint {...props} svgIcon={props.point.svgIcon ?? 'door'} />;
    default:
      return <SimpleInteractionPoint {...props} />;
  }
});

interface InteractionPointDisplayProps {
  /** 为编辑模式临时关闭墙体遮挡 */
  disableWallOcclusion?: boolean;
  /** 地面Y坐标，用于光圈位置 */
  groundY?: number;
  /** 交互触发的最大角度（度），默认45度 */
  maxAngle?: number;
  /** 交互回调，传递点ID和完整的交互点数据 */
  onInteract?: (pointId: string, point: InteractionPoint) => void;
  /** 要显示的交互点列表 */
  points: InteractionPoint[];
  /** 编辑模式下显示地面辅助标记 */
  showEditorGuides?: boolean;
  /** 全局交互触发的最大距离，默认1米，可被每个点的triggerDistance覆盖 */
  triggerDistance?: number;
  /** 可选的墙配置，用于遮挡判定 */
  wallConfig?: WallConfig;
}

/**
 * 交互点显示组件
 * 显示已保存的交互点，并在玩家靠近且面向时高亮
 */
export function InteractionPointDisplay({
  disableWallOcclusion = false,
  groundY,
  maxAngle = 45,
  onInteract,
  points,
  showEditorGuides = false,
  triggerDistance: defaultTriggerDistance = 1,
  wallConfig,
}: InteractionPointDisplayProps) {
  const effectiveWallConfig = disableWallOcclusion ? undefined : wallConfig;
  const allyReferencePoints = useMemo(
    () => points.filter((point) => point.displayType === 'portrait' && point.statusDistanceGroup === 'ally'),
    [points],
  );

  // Stable callback ref — no inline closure per point, enables React.memo
  const handleInteract = useCallback(
    (pointId: string, point: InteractionPoint) => {
      onInteract?.(pointId, point);
    },
    [onInteract],
  );

  return (
    <group>
      {points.map((point) => (
        <React.Fragment key={point.id}>
          {showEditorGuides && (
            <InteractionPointGroundGuide
              groundY={groundY}
              pointPosition={point.position}
            />
          )}
          <SingleInteractionPoint
            allyReferencePoints={allyReferencePoints}
            groundY={groundY}
            maxAngle={maxAngle}
            onInteract={handleInteract}
            point={point}
            triggerDistance={point.triggerDistance ?? defaultTriggerDistance}
            wallConfig={effectiveWallConfig}
          />
        </React.Fragment>
      ))}
    </group>
  );
}
