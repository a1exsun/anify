import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import * as THREE from "three";

import { inputState } from "./inputState";
import { updateCameraOrientation } from "./cameraState";

// Reusable Euler to avoid per-frame allocation
const _euler = new THREE.Euler(0, 0, 0, "YXZ");
const _cameraShakeOffset = new THREE.Vector3();

function normalizeAngle(angle: number): number {
  const twoPi = Math.PI * 2;
  let normalized = angle % twoPi;
  if (normalized <= -Math.PI) normalized += twoPi;
  if (normalized > Math.PI) normalized -= twoPi;
  return normalized;
}

function shortestAngleDelta(from: number, to: number): number {
  return normalizeAngle(to - from);
}

interface CameraControllerProps {
  /** Initial yaw in radians (0 means facing -Z) */
  initialYaw?: number;
  /** Initial pitch in radians */
  initialPitch?: number;

  /** Reset orientation whenever token changes (e.g. switching scene) */
  resetToken?: string;
  /** When true, disable all mouse/touch rotation input (camera stays at initial orientation) */
  locked?: boolean;
  /** 最大俯仰角（弧度） */
  maxPitch?: number;
  /**
   * 桌面端鼠标拖拽灵敏度（视角旋转）
   * Desktop: Mouse drag sensitivity for view rotation
   */
  rotateSpeed?: number;
}

interface CameraLookAtEventDetail {
  durationMs?: number;
  fromPosition?: [number, number, number];
  horizontalOnly?: boolean;
  pitchOffset?: number;
  requestId?: string;
  target: [number, number, number];
}

interface CameraRotateYawEventDetail {
  durationMs?: number;
  requestId?: string;
  targetYaw: number;
}

interface CameraResetEventDetail {
  durationMs?: number;
  requestId?: string;
}

interface CameraShakeEventDetail {
  durationMs?: number;
  frequency?: number;
  intensity?: number;
  requestId?: string;
}

interface RotationTransition {
  durationMs: number;
  fromPitch: number;
  fromYaw: number;
  lockPitch?: boolean;
  mode: "focus" | "reset";
  requestId?: string;
  startedAtMs: number;
  toPitch: number;
  toYaw: number;
}

interface CameraShakeState {
  durationMs: number;
  frequency: number;
  intensity: number;
  requestId?: string;
  seed: number;
  startedAtMs: number;
}

export function CameraController({
  initialYaw = 0,
  initialPitch = 0,
  resetToken,
  locked = false,
  maxPitch = Math.PI / 2.1,
  rotateSpeed = 0.002,
}: CameraControllerProps) {
  const { camera, gl } = useThree();
  const yaw = useRef(initialYaw);
  const pitch = useRef(initialPitch);
  const isDragging = useRef(false);
  const lastPos = useRef({ x: 0, y: 0 });
  const activeTouchId = useRef<null | number>(null);
  const lastTouchPos = useRef({ x: 0, y: 0 });
  // Track last applied values to skip redundant quaternion updates
  // Initialize to NaN so the first frame always applies pitch=0, yaw=0
  const lastAppliedYaw = useRef(NaN);
  const lastAppliedPitch = useRef(NaN);
  const rotationTransitionRef = useRef<RotationTransition | null>(null);
  const shakeRef = useRef<CameraShakeState | null>(null);

  useEffect(() => {
    yaw.current = initialYaw;
    pitch.current = Math.max(-maxPitch, Math.min(maxPitch, initialPitch));
    rotationTransitionRef.current = null;
    lastAppliedYaw.current = NaN;
    lastAppliedPitch.current = NaN;
    updateCameraOrientation(yaw.current, pitch.current);
  }, [initialYaw, initialPitch, maxPitch, resetToken]);

  // Desktop: Mouse drag controls
  useEffect(() => {
    if (locked) return;
    const canvas = gl.domElement;

    const onMouseDown = (e: MouseEvent) => {
      isDragging.current = true;
      lastPos.current = { x: e.clientX, y: e.clientY };
    };

    const onMouseMove = (e: MouseEvent) => {
      if (!isDragging.current || inputState.disabled) {
        return;
      }

      const deltaX = e.clientX - lastPos.current.x;
      const deltaY = e.clientY - lastPos.current.y;

      yaw.current -= deltaX * rotateSpeed;
      if (!inputState.pitchLocked && !inputState.pitchInputLocked) {
        pitch.current = Math.max(
          -maxPitch,
          Math.min(maxPitch, pitch.current - deltaY * rotateSpeed),
        );
      }
      lastPos.current = { x: e.clientX, y: e.clientY };
    };

    const onMouseUp = () => {
      isDragging.current = false;
    };

    canvas.addEventListener("mousedown", onMouseDown);
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);

    return () => {
      canvas.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };
  }, [gl, locked, rotateSpeed, maxPitch]);

  // Mobile: Touch drag controls
  // Sensitivity: half screen width = 90°, half screen height = 60°
  useEffect(() => {
    if (locked) return;
    const canvas = gl.domElement;

    const onTouchStart = (e: TouchEvent) => {
      if (activeTouchId.current !== null || inputState.disabled) {return;}

      e.preventDefault();
      const touch = e.changedTouches[0];
      activeTouchId.current = touch.identifier;
      lastTouchPos.current = { x: touch.clientX, y: touch.clientY };
    };

    const onTouchMove = (e: TouchEvent) => {
      if (activeTouchId.current === null || inputState.disabled) {return;}

      e.preventDefault();
      for (const touch of Array.from(e.changedTouches)) {
        if (touch.identifier === activeTouchId.current) {
          const deltaX = touch.clientX - lastTouchPos.current.x;
          const deltaY = touch.clientY - lastTouchPos.current.y;

          // π radians per screenWidth pixels (half screen = 90°)
          const yawSensitivity = Math.PI / window.innerWidth;
          // 2π/3 radians per screenHeight pixels (half screen = 60°)
          const pitchSensitivity = (2 * Math.PI) / (3 * window.innerHeight);

          yaw.current -= deltaX * yawSensitivity;
          if (!inputState.pitchLocked && !inputState.pitchInputLocked) {
            pitch.current = Math.max(
              -maxPitch,
              Math.min(maxPitch, pitch.current - deltaY * pitchSensitivity),
            );
          }

          lastTouchPos.current = { x: touch.clientX, y: touch.clientY };
          break;
        }
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (activeTouchId.current === null) {return;}

      let touchStillActive = false;
      for (const touch of Array.from(e.touches)) {
        if (touch.identifier === activeTouchId.current) {
          touchStillActive = true;
          break;
        }
      }

      if (!touchStillActive) {
        activeTouchId.current = null;
      }
    };

    canvas.addEventListener("touchstart", onTouchStart, { passive: false });
    window.addEventListener("touchmove", onTouchMove, { passive: false });
    window.addEventListener("touchend", onTouchEnd);
    window.addEventListener("touchcancel", onTouchEnd);

    return () => {
      canvas.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("touchend", onTouchEnd);
      window.removeEventListener("touchcancel", onTouchEnd);
    };
  }, [gl, locked, maxPitch]);

  useEffect(() => {
    const startRotationTransition = (
      targetYaw: number,
      targetPitch: number,
      mode: RotationTransition["mode"],
      requestId?: string,
      durationMs?: number,
      options?: { lockPitch?: boolean },
    ) => {
      const fromYaw = normalizeAngle(yaw.current);
      const toYaw = fromYaw + shortestAngleDelta(fromYaw, normalizeAngle(targetYaw));
      const lockPitch = options?.lockPitch ?? false;
      rotationTransitionRef.current = {
        fromYaw,
        fromPitch: lockPitch ? targetPitch : pitch.current,
        lockPitch,
        toYaw,
        toPitch: Math.max(-maxPitch, Math.min(maxPitch, targetPitch)),
        mode,
        requestId,
        durationMs: Math.max(120, durationMs ?? 520),
        startedAtMs: performance.now(),
      };
    };

    const onLookAt = (event: Event) => {
      const detail = (event as CustomEvent<CameraLookAtEventDetail>).detail;
      if (!detail || !Array.isArray(detail.target) || detail.target.length !== 3) return;
      const fromPosition = detail.fromPosition ?? [camera.position.x, camera.position.y, camera.position.z];
      const toTarget = new THREE.Vector3(
        detail.target[0] - fromPosition[0],
        detail.target[1] - fromPosition[1],
        detail.target[2] - fromPosition[2],
      );
      if (detail.horizontalOnly) {
        toTarget.y = 0;
      }
      if (toTarget.lengthSq() < 1e-6) return;
      toTarget.normalize();
      const horizontalLength = Math.hypot(toTarget.x, toTarget.z);
      const targetYaw = Math.atan2(-toTarget.x, -toTarget.z);
      const basePitch = detail.horizontalOnly
        ? 0
        : Math.atan2(toTarget.y, horizontalLength);
      const targetPitch = basePitch + (detail.pitchOffset ?? 0);
      if (detail.horizontalOnly) {
        pitch.current = 0;
      }
      startRotationTransition(targetYaw, targetPitch, "focus", detail.requestId, detail.durationMs, {
        lockPitch: detail.horizontalOnly,
      });
    };

    const onRotateYaw = (event: Event) => {
      const detail = (event as CustomEvent<CameraRotateYawEventDetail>).detail;
      if (!detail || typeof detail.targetYaw !== "number") return;
      startRotationTransition(
        detail.targetYaw,
        pitch.current,
        "focus",
        detail.requestId,
        detail.durationMs,
        { lockPitch: true },
      );
    };

    const onReset = (event: Event) => {
      const detail = (event as CustomEvent<CameraResetEventDetail>).detail;
      startRotationTransition(initialYaw, initialPitch, "reset", detail?.requestId, detail?.durationMs);
    };

    const onShake = (event: Event) => {
      const detail = (event as CustomEvent<CameraShakeEventDetail>).detail;
      shakeRef.current = {
        durationMs: Math.max(120, detail?.durationMs ?? 420),
        frequency: Math.max(4, detail?.frequency ?? 11),
        intensity: THREE.MathUtils.clamp(detail?.intensity ?? 1, 0.25, 2.4),
        requestId: detail?.requestId,
        seed: Math.random() * Math.PI * 2,
        startedAtMs: performance.now(),
      };
    };

    document.addEventListener("exploreScene:cameraLookAt", onLookAt as EventListener);
    document.addEventListener("exploreScene:cameraRotateYaw", onRotateYaw as EventListener);
    document.addEventListener("exploreScene:cameraReset", onReset as EventListener);
    document.addEventListener("exploreScene:cameraShake", onShake as EventListener);
    return () => {
      document.removeEventListener("exploreScene:cameraLookAt", onLookAt as EventListener);
      document.removeEventListener("exploreScene:cameraRotateYaw", onRotateYaw as EventListener);
      document.removeEventListener("exploreScene:cameraReset", onReset as EventListener);
      document.removeEventListener("exploreScene:cameraShake", onShake as EventListener);
    };
  }, [camera, initialPitch, initialYaw, maxPitch]);

  useFrame(() => {
    const rotationTransition = rotationTransitionRef.current;
    if (rotationTransition) {
      const elapsedMs = performance.now() - rotationTransition.startedAtMs;
      const progress = Math.min(1, elapsedMs / rotationTransition.durationMs);
      const easedProgress = 1 - Math.pow(1 - progress, 3);

      yaw.current = rotationTransition.fromYaw + (rotationTransition.toYaw - rotationTransition.fromYaw) * easedProgress;
      pitch.current = rotationTransition.lockPitch
        ? rotationTransition.toPitch
        : rotationTransition.fromPitch + (rotationTransition.toPitch - rotationTransition.fromPitch) * easedProgress;

      if (progress >= 1) {
        yaw.current = rotationTransition.toYaw;
        pitch.current = rotationTransition.toPitch;
        rotationTransitionRef.current = null;
        document.dispatchEvent(
          new CustomEvent("exploreScene:cameraFocusComplete", {
            detail: { mode: rotationTransition.mode, requestId: rotationTransition.requestId },
          }),
        );
      }
    }

    // When input is disabled, skip user-driven updates but still apply quaternion
    if (!inputState.disabled) {
      // When pitch is locked, smoothly return to horizontal (pitch = 0)
      if (!rotationTransition && inputState.pitchLocked) {
        pitch.current += (0 - pitch.current) * 0.15;
      }
    }

    const rotationUnchanged = (
      yaw.current === lastAppliedYaw.current &&
      pitch.current === lastAppliedPitch.current
    );

    if (!rotationUnchanged) {
      lastAppliedYaw.current = yaw.current;
      lastAppliedPitch.current = pitch.current;

      _euler.set(pitch.current, yaw.current, 0);
      camera.quaternion.setFromEuler(_euler);
      updateCameraOrientation(yaw.current, pitch.current);
    }

    const shake = shakeRef.current;
    if (!shake) {
      return;
    }

    const elapsedMs = performance.now() - shake.startedAtMs;
    const progress = Math.min(1, elapsedMs / shake.durationMs);
    const envelope = Math.sin((1 - Math.pow(1 - progress, 2)) * Math.PI);
    const time = elapsedMs / 1000;
    const frequency = shake.frequency * Math.PI * 2;
    const amplitude = 0.04 * shake.intensity * envelope;

    _cameraShakeOffset.set(
      Math.sin(time * frequency + shake.seed) * amplitude,
      Math.cos(time * frequency * 1.32 + shake.seed * 0.8) * amplitude * 0.65,
      Math.sin(time * frequency * 0.86 + shake.seed * 1.6) * amplitude * 0.42,
    );
    camera.position.add(_cameraShakeOffset);

    if (progress >= 1) {
      shakeRef.current = null;
    }
  });

  return null;
}
