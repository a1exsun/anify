import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import * as THREE from "three";

// Reused to avoid per-frame allocation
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

interface BattleCameraProps {
  /** Eye height above startPosition and above every focus position */
  height: number;
  /** Initial pitch in radians. Yaw starts at 0, which faces -Z. */
  initialPitch: number;
  startPosition: [number, number, number];
}

interface CameraFocusEventDetail {
  durationMs: number;
  position: [number, number, number];
  requestId: string;
}

interface CameraRotateYawEventDetail {
  durationMs: number;
  requestId: string;
  targetYaw: number;
}

interface CameraResetEventDetail {
  durationMs: number;
  requestId: string;
}

interface CameraShakeEventDetail {
  durationMs: number;
  frequency: number;
  intensity: number;
}

type TransitionMode = "focus" | "reset";

interface Transition {
  durationMs: number;
  mode: TransitionMode;
  requestId: string;
  startedAtMs: number;
}

interface MoveTransition extends Transition {
  from: THREE.Vector3;
  to: THREE.Vector3;
}

interface RotationTransition extends Transition {
  fromPitch: number;
  fromYaw: number;
  toPitch: number;
  toYaw: number;
}

interface CameraShake extends CameraShakeEventDetail {
  seed: number;
  startedAtMs: number;
}

function progressOf(transition: { durationMs: number; startedAtMs: number }): number {
  return Math.min(1, (performance.now() - transition.startedAtMs) / transition.durationMs);
}

function easeOutCubic(progress: number): number {
  return 1 - Math.pow(1 - progress, 3);
}

function easeInOutCubic(progress: number): number {
  return progress < 0.5 ? 4 * progress ** 3 : 1 - Math.pow(-2 * progress + 2, 3) / 2;
}

function dispatchFocusComplete({ mode, requestId }: Transition): void {
  document.dispatchEvent(new CustomEvent("battle:cameraFocusComplete", { detail: { mode, requestId } }));
}

/** The battle camera takes no player input. It only follows the battle:camera* events of the battle page. */
export function BattleCamera({ height, initialPitch, startPosition }: BattleCameraProps) {
  const { camera } = useThree();
  const position = useRef(new THREE.Vector3(...startPosition));
  const yaw = useRef(0);
  const pitch = useRef(initialPitch);
  const moveRef = useRef<MoveTransition | null>(null);
  const rotationRef = useRef<RotationTransition | null>(null);
  const shakeRef = useRef<CameraShake | null>(null);

  useEffect(() => {
    const startMove = (
      target: [number, number, number],
      mode: TransitionMode,
      { durationMs, requestId }: CameraResetEventDetail,
    ) => {
      moveRef.current = {
        durationMs,
        from: position.current.clone(),
        mode,
        requestId,
        startedAtMs: performance.now(),
        to: new THREE.Vector3(...target),
      };
    };

    const startRotation = (
      targetYaw: number,
      targetPitch: number,
      mode: TransitionMode,
      { durationMs, requestId }: CameraResetEventDetail,
    ) => {
      const fromYaw = normalizeAngle(yaw.current);
      rotationRef.current = {
        durationMs,
        fromPitch: pitch.current,
        fromYaw,
        mode,
        requestId,
        startedAtMs: performance.now(),
        toPitch: targetPitch,
        toYaw: fromYaw + shortestAngleDelta(fromYaw, normalizeAngle(targetYaw)),
      };
    };

    const onFocus = (event: Event) => {
      const { detail } = event as CustomEvent<CameraFocusEventDetail>;
      startMove(detail.position, "focus", detail);
    };

    const onRotateYaw = (event: Event) => {
      const { detail } = event as CustomEvent<CameraRotateYawEventDetail>;
      startRotation(detail.targetYaw, pitch.current, "focus", detail);
    };

    const onReset = (event: Event) => {
      const { detail } = event as CustomEvent<CameraResetEventDetail>;
      startMove(startPosition, "reset", detail);
      startRotation(0, initialPitch, "reset", detail);
    };

    const onShake = (event: Event) => {
      const { detail } = event as CustomEvent<CameraShakeEventDetail>;
      shakeRef.current = { ...detail, seed: Math.random() * Math.PI * 2, startedAtMs: performance.now() };
    };

    document.addEventListener("battle:cameraFocus", onFocus);
    document.addEventListener("battle:cameraRotateYaw", onRotateYaw);
    document.addEventListener("battle:cameraReset", onReset);
    document.addEventListener("battle:cameraShake", onShake);
    return () => {
      document.removeEventListener("battle:cameraFocus", onFocus);
      document.removeEventListener("battle:cameraRotateYaw", onRotateYaw);
      document.removeEventListener("battle:cameraReset", onReset);
      document.removeEventListener("battle:cameraShake", onShake);
    };
  }, [initialPitch, startPosition]);

  useFrame(() => {
    const move = moveRef.current;
    if (move) {
      const progress = progressOf(move);
      const eased = move.mode === "focus" ? easeInOutCubic(progress) : easeOutCubic(progress);
      position.current.lerpVectors(move.from, move.to, eased);
      if (progress >= 1) {
        // Clear it first, because the page may answer the event with the next move.
        moveRef.current = null;
        dispatchFocusComplete(move);
      }
    }
    camera.position.copy(position.current);
    camera.position.y += height;

    const rotation = rotationRef.current;
    if (rotation) {
      const progress = progressOf(rotation);
      const eased = easeOutCubic(progress);
      yaw.current = rotation.fromYaw + (rotation.toYaw - rotation.fromYaw) * eased;
      pitch.current = rotation.fromPitch + (rotation.toPitch - rotation.fromPitch) * eased;
      if (progress >= 1) {
        rotationRef.current = null;
        dispatchFocusComplete(rotation);
      }
    }
    camera.quaternion.setFromEuler(_euler.set(pitch.current, yaw.current, 0));

    const shake = shakeRef.current;
    if (!shake) return;

    const progress = progressOf(shake);
    const envelope = Math.sin((1 - Math.pow(1 - progress, 2)) * Math.PI);
    const time = (performance.now() - shake.startedAtMs) / 1000;
    const frequency = shake.frequency * Math.PI * 2;
    const amplitude = 0.04 * shake.intensity * envelope;

    _cameraShakeOffset.set(
      Math.sin(time * frequency + shake.seed) * amplitude,
      Math.cos(time * frequency * 1.32 + shake.seed * 0.8) * amplitude * 0.65,
      Math.sin(time * frequency * 0.86 + shake.seed * 1.6) * amplitude * 0.42,
    );
    camera.position.add(_cameraShakeOffset);

    if (progress >= 1) shakeRef.current = null;
  });

  return null;
}
