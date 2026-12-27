import { Html, useTexture } from "@react-three/drei";
import { extend, type ThreeEvent, useFrame, useThree } from "@react-three/fiber";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAppI18n } from "@/i18n/useAppI18n";
import { SentryErrorBoundary } from "@/lib/observability/sentry";
import * as THREE from "three";
import { shaderMaterial } from "@react-three/drei";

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

extend({ GlowRingMaterial, PortraitImpactMaterial });

import type { BattlePortrait } from "./types";

/** 立绘偏离视线超过该角度（度）时变暗 */
const MAX_FACING_ANGLE = 45;
/** 敌人可点范围在屏幕上的最小边长（像素） */
const MIN_HIT_AREA_PX = 44;
/** 盟友头顶的视线在敌人所在距离上的高度，和战斗开始、镜头靠近敌人时到敌人的距离 */
const ABOVE_ALLIES = 1.38;
const FAR_DISTANCE = 9.8;
const NEAR_DISTANCE = 5;
/** 名字和血条的高度（像素） */
const STATUS_HEIGHT_PX = 44;
/** 屏幕比这矮时，盟友头顶和工具栏之间放不下占位形象，改放在名字右边这么远处（像素） */
const SHORT_SCREEN_PX = 740;
const BESIDE_NAME_PX = 100;

/** 没有图片的敌人的占位形象：一个有角、眼睛发光的影子 */
let placeholderTexture: THREE.Texture | undefined;
function getPlaceholderTexture(): THREE.Texture {
  if (placeholderTexture) return placeholderTexture;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const context = canvas.getContext("2d")!;
  const body = new Path2D("M58 20 Q66 58 90 62 Q128 46 166 62 Q190 58 198 20 Q222 62 200 98 Q232 142 226 236 L198 212 L176 238 L152 212 L128 240 L104 212 L80 238 L58 212 L30 236 Q24 142 56 98 Q34 62 58 20 Z");
  const shade = context.createLinearGradient(0, 20, 0, 240);
  shade.addColorStop(0, "#4c3b78");
  shade.addColorStop(1, "#17112b");
  context.fillStyle = shade;
  context.fill(body);
  context.lineJoin = "round";
  context.lineWidth = 7;
  context.strokeStyle = "#fecdd3";
  context.stroke(body);
  context.fillStyle = "#fb7185";
  context.fill(new Path2D("M78 104 L116 122 Q98 142 82 128 Z M178 104 L140 122 Q158 142 174 128 Z"));
  placeholderTexture = new THREE.CanvasTexture(canvas);
  placeholderTexture.colorSpace = THREE.SRGBColorSpace;
  return placeholderTexture;
}

interface SinglePortraitProps {
  allyPortraits: BattlePortrait[];
  /** 地面Y坐标，用于光圈位置 */
  groundY: number;
  onSelect: (portrait: BattlePortrait) => void;
  portrait: BattlePortrait;
}


function getBarPercent(current: number, max: number): number {
  if (max <= 0) return 0;
  return Math.max(0, Math.min(100, (current / max) * 100));
}

function hasImageUrl(imageUrl?: string): imageUrl is string {
  return typeof imageUrl === "string" && imageUrl.trim().length > 0;
}

/** 立绘（仅绕 Y 轴旋转，始终面向相机）；没有图片时用占位形象代替 */
function Portrait({ allyPortraits, groundY, onSelect, portrait, texture: picture }: SinglePortraitProps & { texture?: THREE.Texture }) {
  const texture = picture ?? getPlaceholderTexture();
  const { t } = useAppI18n();
  const groupRef = useRef<THREE.Group>(null);
  const ringMaterialRef = useRef<THREE.ShaderMaterial>(null);
  const { camera, size } = useThree();
  const [isFacing, setIsFacing] = useState(false);
  const wasFacingRef = useRef(false);

  // 计算图片尺寸（保持纵横比，基础高度1米，可选缩放）
  const dimensions = useMemo(() => {
    const scale = portrait.imageScale;
    const baseHeight = 1 * scale;
    const img = texture.image as { width?: number; height?: number } | undefined;
    const aspectRatio = img?.width && img?.height ? img.width / img.height : 1;
    // 光圈的平面尺寸（需要足够大以容纳发光效果）
    const ringSize = 0.5 * scale;
    return { height: baseHeight, ringSize, width: baseHeight * aspectRatio };
  }, [texture, portrait.imageScale]);
  const portraitHitArea = useMemo(() => ({
    height: dimensions.height * 0.45,
    width: dimensions.width * 0.42,
    yOffset: dimensions.height * 0.02,
  }), [dimensions.height, dimensions.width]);
  const status = portrait.status;
  const statusDisplayMode: BattlePortrait["statusDisplayMode"] = portrait.statusDisplayMode ?? "full";
  const hpPercent = status ? getBarPercent(status.hp.current, status.hp.max) : 0;
  const mpPercent = status ? getBarPercent(status.mp.current, status.mp.max) : 0;
  const stateBadgeLabel = status?.stateIcon ?? "•";
  const statusAvatarUrl = picture && hasImageUrl(status?.avatarUrl) ? status.avatarUrl : undefined;
  const baseStatusPanelYOffset = 0.8;
  const statusDistanceCompensation = 0.04;
  const statusHtmlRef = useRef<THREE.Group>(null);
  const hitAreaRef = useRef<THREE.Mesh>(null);
  // 正前方有盟友时，占位形象先避开他，镜头越过盟友靠近后回到原位
  const shiftRef = useRef({ x: 0, y: 0 });
  const isAllyPortrait = portrait.side === "ally";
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
  const lastHitVersionRef = useRef(portrait.hitEffect?.version ?? 0);
  const activePortraitColor = useMemo(() => new THREE.Color("#ffffff"), []);
  const inactivePortraitColor = useMemo(() => new THREE.Color("#888888"), []);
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

  useFrame((state) => {
    if (!groupRef.current) return;

    // 更新光圈材质的时间
    if (ringMaterialRef.current) {
      ringMaterialRef.current.uniforms.uTime.value = state.clock.elapsedTime;
    }

    // 计算从相机到光点的向量
    toPoint.current.set(
      portrait.position[0] - camera.position.x,
      portrait.position[1] - camera.position.y,
      portrait.position[2] - camera.position.z,
    );

    const dist = toPoint.current.length();
    camera.getWorldDirection(cameraDir.current);
    const angle = cameraDir.current.angleTo(toPoint.current.normalize());
    const nowFacing = THREE.MathUtils.radToDeg(angle) < MAX_FACING_ANGLE;

    if (nowFacing !== wasFacingRef.current) {
      wasFacingRef.current = nowFacing;
      setIsFacing(nowFacing);
    }

    if (statusHtmlRef.current) {
      let extraOffset = 0;

      if (!isAllyPortrait && allyPortraits.length > 0) {
        let nearestAllyDistance = Number.POSITIVE_INFINITY;

        for (const ally of allyPortraits) {
          allyToCamera.current.set(
            ally.position[0] - camera.position.x,
            ally.position[1] - camera.position.y,
            ally.position[2] - camera.position.z,
          );
          nearestAllyDistance = Math.min(nearestAllyDistance, allyToCamera.current.length());
        }

        extraOffset = Math.max(0, dist - nearestAllyDistance) * statusDistanceCompensation;
      }

      const fov = THREE.MathUtils.degToRad((camera as THREE.PerspectiveCamera).fov);
      const pixel = 2 * dist * Math.tan(fov / 2) / size.height;
      const blocked = !picture && allyPortraits.some((ally) => ally !== portrait && Math.abs(ally.position[0]) < 0.1);
      const away = blocked ? THREE.MathUtils.clamp((dist - NEAR_DISTANCE) / (FAR_DISTANCE - NEAR_DISTANCE), 0, 1) : 0;
      const beside = size.height < SHORT_SCREEN_PX;
      const above = beside ? 0 : away;
      const nameHeight = STATUS_HEIGHT_PX * pixel;
      const statusY = THREE.MathUtils.lerp(baseStatusPanelYOffset + extraOffset, ABOVE_ALLIES + nameHeight / 2, above);
      statusHtmlRef.current.position.y = statusY;
      const shift = shiftRef.current;
      shift.x = beside ? away * BESIDE_NAME_PX * pixel : 0;
      shift.y = beside ? away * statusY : above * (ABOVE_ALLIES + nameHeight + dimensions.height / 2);

      if (hitAreaRef.current) {
        // 向上盖住整个名字，因为正前方的盟友会挡住敌人的下半身。占位形象避开盟友时也盖住它。
        const minSize = MIN_HIT_AREA_PX * pixel;
        const bottom = THREE.MathUtils.lerp(portraitHitArea.yOffset - portraitHitArea.height / 2, ABOVE_ALLIES, above);
        const height = Math.max(statusY + minSize / 2, shift.y + portraitHitArea.height / 2) - bottom;
        hitAreaRef.current.position.x = shift.x / 2;
        hitAreaRef.current.position.y = bottom + height / 2;
        hitAreaRef.current.scale.set(Math.max(1, minSize / portraitHitArea.width) + shift.x / portraitHitArea.width, height / portraitHitArea.height, 1);
      }
    }
  });

  // 立绘 mesh 的 ref，用于柱面 Billboard（仅绕 Y 轴旋转）
  const meshRef = useRef<THREE.Mesh>(null);

  useEffect(() => {
    const nextVersion = portrait.hitEffect?.version ?? 0;
    if (nextVersion <= lastHitVersionRef.current) {
      return;
    }
    lastHitVersionRef.current = nextVersion;
    impactStateRef.current = {
      active: true,
      durationMs: 420,
      intensity: THREE.MathUtils.clamp(portrait.hitEffect?.intensity ?? 1, 0.6, 2.2),
      seed: Math.random() * Math.PI * 2,
      startedAtMs: performance.now(),
    };
  }, [portrait.hitEffect?.intensity, portrait.hitEffect?.version]);

  useFrame((state) => {
    if (!meshRef.current) return;
    // 只取 XZ 平面方向，让立绘始终竖直朝向相机
    const dx = camera.position.x - portrait.position[0];
    const dz = camera.position.z - portrait.position[2];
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

    meshRef.current.position.set(shiftRef.current.x + offsetX, shiftRef.current.y + offsetY, offsetZ);
    meshRef.current.scale.set(1, 1, 1);
    meshRef.current.rotation.z = 0;

    if (portraitMaterialRef.current) {
      const baseColor = isFacing ? activePortraitColor : inactivePortraitColor;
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
    onSelect(portrait);
  }, [onSelect, portrait]);

  return (
    <group ref={groupRef} position={portrait.position}>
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
          color={isFacing ? "#ffffff" : "#888888"}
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
            key={`${portrait.id}-impact-${index}`}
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
        ref={hitAreaRef}
        position={[0, portraitHitArea.yOffset, 0.002]}
        renderOrder={1000}
        onClick={handlePortraitClick}
      >
        <planeGeometry args={[portraitHitArea.width, portraitHitArea.height]} />
        <meshBasicMaterial
          transparent
          opacity={0.001}
          color="#ffffff"
          side={THREE.DoubleSide}
          depthTest={false}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      {/* 面向时在脚下显示荧光光圈 */}
      {isFacing && (
        <mesh
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0, groundY - portrait.position[1] + 0.01, 0]}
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
            data-testid="battle-enemy-status"
            style={{
              width: statusDisplayMode === "full" ? "200px" : "max-content",
              minWidth: "112px",
              maxWidth: "220px",
              // The panel is centred on its point: this lifts it by half a row when the state has one of its own.
              marginBottom: statusDisplayMode === "full" ? "26px" : undefined,
              padding: "2px 4px",
              color: "#f5f8ff",
              lineHeight: 1.15,
            }}
          >
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", marginBottom: "4px", gap: "4px" }}>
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
                <span className="text-base" style={{ fontWeight: 700, minWidth: 0, overflowWrap: "anywhere" }}>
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

function ImagePortrait(props: SinglePortraitProps) {
  return <Portrait {...props} texture={useTexture(props.portrait.imageUrl!)} />;
}

// React.memo prevents re-renders when the parent re-renders with the same props
const SinglePortrait = React.memo(function SinglePortrait(props: SinglePortraitProps) {
  const { imageUrl } = props.portrait;
  if (!hasImageUrl(imageUrl)) return <Portrait {...props} />;
  return (
    <SentryErrorBoundary key={imageUrl} fallback={<Portrait {...props} />}>
      <ImagePortrait {...props} />
    </SentryErrorBoundary>
  );
});

interface BattlePortraitsProps {
  groundY: number;
  onSelect: (portrait: BattlePortrait) => void;
  portraits: BattlePortrait[];
}

/** 战斗中的敌方与盟友立绘 */
export function BattlePortraits({ groundY, onSelect, portraits }: BattlePortraitsProps) {
  const allyPortraits = useMemo(
    () => portraits.filter((portrait) => portrait.side === "ally"),
    [portraits],
  );

  return (
    <group>
      {portraits.map((portrait) => (
        <SinglePortrait
          key={portrait.id}
          allyPortraits={allyPortraits}
          groundY={groundY}
          onSelect={onSelect}
          portrait={portrait}
        />
      ))}
    </group>
  );
}
