import { useFrame, useThree } from "@react-three/fiber";
import { CapsuleCollider, type RapierRigidBody, RigidBody } from "@react-three/rapier";
import { useEffect, useRef } from "react";
import * as THREE from "three";

import { inputState, setJumpPressed, setRunning } from "./inputState";
import { updatePlayerPosition } from "./playerState";

// Reusable vectors to avoid per-frame allocation (300 objects/sec → 0)
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _moveDirection = new THREE.Vector3();
const _focusLerpPosition = new THREE.Vector3();

type CameraFocusEasing = "easeInOutCubic" | "easeOutCubic" | "linear";

function applyCameraFocusEasing(progress: number, easing: CameraFocusEasing): number {
  switch (easing) {
    case "linear":
      return progress;
    case "easeInOutCubic":
      return progress < 0.5
        ? 4 * progress * progress * progress
        : 1 - Math.pow(-2 * progress + 2, 3) / 2;
    case "easeOutCubic":
    default:
      return 1 - Math.pow(1 - progress, 3);
  }
}

interface PlayerControllerProps {
  /**
   * 摄像机相对于玩家的高度偏移
   * Camera height offset from player position (eye level)
   */
  cameraHeight?: number;

  /**
   * 跳跃力度
   * Jump impulse strength
   */
  jumpForce?: number;
  /**
   * 移动速度（同时影响键盘和左摇杆）
   * Movement speed for both keyboard (WASD) and mobile left joystick
   */
  moveSpeed?: number;
  /** When true, block all player locomotion input while keeping scripted camera moves working */
  disableMovement?: boolean;
  /** 玩家初始位置 */
  startPosition?: [number, number, number];
}

interface CameraFocusEventDetail {
  durationMs?: number;
  easing?: CameraFocusEasing;
  position: [number, number, number];
  requestId?: string;
}

interface CameraResetEventDetail {
  durationMs?: number;
  requestId?: string;
}

interface CameraTransition {
  durationMs: number;
  easing: CameraFocusEasing;
  from: THREE.Vector3;
  mode: "focus" | "reset";
  requestId?: string;
  startedAtMs: number;
  to: THREE.Vector3;
}

export function PlayerController({
  cameraHeight = 0.8,
  disableMovement = false,
  moveSpeed = 1,
  startPosition = [0, 1, 0],
}: PlayerControllerProps) {
  const rigidBodyRef = useRef<RapierRigidBody>(null);
  const { camera } = useThree();
  const initialPositionRef = useRef(new THREE.Vector3(startPosition[0], startPosition[1], startPosition[2]));
  const focusTransitionRef = useRef<CameraTransition | null>(null);
  const focusHoldPositionRef = useRef<THREE.Vector3 | null>(null);

  // Keyboard state
  const moveState = useRef({
    backward: false,
    forward: false,
    jump: false,
    left: false,
    right: false,
    sprint: false,
  });

  // Track if player can jump (grounded check)
  const canJump = useRef(true);

  useEffect(() => {
    initialPositionRef.current.set(startPosition[0], startPosition[1], startPosition[2]);
  }, [startPosition]);

  // Setup keyboard controls
  useEffect(() => {
    if (disableMovement) {
      moveState.current.backward = false;
      moveState.current.forward = false;
      moveState.current.jump = false;
      moveState.current.left = false;
      moveState.current.right = false;
      moveState.current.sprint = false;
      inputState.jump = false;
      setJumpPressed(false);
      setRunning(false);
      return;
    }

    const onKeyDown = (e: KeyboardEvent) => {
      switch (e.code) {
        case "ArrowDown":
        case "KeyS":
          moveState.current.backward = true;
          break;
        case "ArrowLeft":
        case "KeyA":
          moveState.current.left = true;
          break;
        case "ArrowRight":
        case "KeyD":
          moveState.current.right = true;
          break;
        case "ArrowUp":
        case "KeyW":
          moveState.current.forward = true;
          break;
        case "Space":
          moveState.current.jump = true;
          setJumpPressed(true);
          break;
        case "ShiftLeft":
        case "ShiftRight":
          if (!moveState.current.sprint) {
            moveState.current.sprint = true;
            setRunning(true);
          }
          break;
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      switch (e.code) {
        case "ArrowDown":
        case "KeyS":
          moveState.current.backward = false;
          break;
        case "ArrowLeft":
        case "KeyA":
          moveState.current.left = false;
          break;
        case "ArrowRight":
        case "KeyD":
          moveState.current.right = false;
          break;
        case "ArrowUp":
        case "KeyW":
          moveState.current.forward = false;
          break;
        case "Space":
          moveState.current.jump = false;
          setJumpPressed(false);
          break;
        case "ShiftLeft":
        case "ShiftRight":
          moveState.current.sprint = false;
          setRunning(false);
          break;
      }
    };

    // Keys released after the window or an embedded game takes focus never report keyup here
    const onBlur = () => {
      moveState.current.backward = false;
      moveState.current.forward = false;
      moveState.current.left = false;
      moveState.current.right = false;
      if (moveState.current.jump) {
        moveState.current.jump = false;
        setJumpPressed(false);
      }
      if (moveState.current.sprint) {
        moveState.current.sprint = false;
        setRunning(false);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);

    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      // Ensure sprint is cleared on cleanup
      if (moveState.current.jump) {
        moveState.current.jump = false;
        setJumpPressed(false);
      }
      if (moveState.current.sprint) {
        moveState.current.sprint = false;
        setRunning(false);
      }
    };
  }, [disableMovement]);

  useEffect(() => {
    const startTransition = (
      targetPosition: [number, number, number],
      mode: CameraTransition["mode"],
      requestId?: string,
      durationMs?: number,
      easing?: CameraFocusEasing,
    ) => {
      const body = rigidBodyRef.current;
      if (!body) return;

      const current = body.translation();
      focusHoldPositionRef.current = null;
      focusTransitionRef.current = {
        from: new THREE.Vector3(current.x, current.y, current.z),
        to: new THREE.Vector3(targetPosition[0], targetPosition[1], targetPosition[2]),
        mode,
        requestId,
        easing: easing ?? "easeOutCubic",
        durationMs: Math.max(120, durationMs ?? 550),
        startedAtMs: performance.now(),
      };
    };

    const onFocusCamera = (event: Event) => {
      const detail = (event as CustomEvent<CameraFocusEventDetail>).detail;
      if (!detail || !Array.isArray(detail.position) || detail.position.length !== 3) return;
      startTransition(detail.position, "focus", detail.requestId, detail.durationMs, detail.easing);
    };

    const onResetCamera = (event: Event) => {
      const detail = (event as CustomEvent<CameraResetEventDetail>).detail;
      const target: [number, number, number] = [
        initialPositionRef.current.x,
        initialPositionRef.current.y,
        initialPositionRef.current.z,
      ];
      startTransition(target, "reset", detail?.requestId, detail?.durationMs);
    };

    document.addEventListener("exploreScene:cameraFocus", onFocusCamera as EventListener);
    document.addEventListener("exploreScene:cameraReset", onResetCamera as EventListener);
    return () => {
      document.removeEventListener("exploreScene:cameraFocus", onFocusCamera as EventListener);
      document.removeEventListener("exploreScene:cameraReset", onResetCamera as EventListener);
    };
  }, []);

  // Update physics and camera each frame
  useFrame(() => {
    if (!rigidBodyRef.current) {return;}
    const body = rigidBodyRef.current;

    const transition = focusTransitionRef.current;
    if (transition) {
      const elapsedMs = performance.now() - transition.startedAtMs;
      const progress = Math.min(1, elapsedMs / transition.durationMs);
      const easedProgress = applyCameraFocusEasing(progress, transition.easing);

      _focusLerpPosition.lerpVectors(transition.from, transition.to, easedProgress);
      body.setTranslation(
        {
          x: _focusLerpPosition.x,
          y: _focusLerpPosition.y,
          z: _focusLerpPosition.z,
        },
        true,
      );
      body.setLinvel({ x: 0, y: 0, z: 0 }, true);

      camera.position.set(_focusLerpPosition.x, _focusLerpPosition.y + cameraHeight, _focusLerpPosition.z);
      updatePlayerPosition(_focusLerpPosition.x, _focusLerpPosition.y, _focusLerpPosition.z);

      if (progress >= 1) {
        focusTransitionRef.current = null;
        focusHoldPositionRef.current = transition.mode === "focus" ? transition.to.clone() : null;
        document.dispatchEvent(
          new CustomEvent("exploreScene:cameraFocusComplete", {
            detail: { mode: transition.mode, requestId: transition.requestId },
          }),
        );
      }
      return;
    }

    const holdPosition = focusHoldPositionRef.current;
    if (holdPosition) {
      body.setTranslation(
        {
          x: holdPosition.x,
          y: holdPosition.y,
          z: holdPosition.z,
        },
        true,
      );
      body.setLinvel({ x: 0, y: 0, z: 0 }, true);

      camera.position.set(holdPosition.x, holdPosition.y + cameraHeight, holdPosition.z);
      updatePlayerPosition(holdPosition.x, holdPosition.y, holdPosition.z);
      return;
    }

    // Get current velocity (preserve Y for gravity)
    const currentVelocity = body.linvel();

    // Check if grounded (Y velocity near zero means on ground)
    const isGrounded = Math.abs(currentVelocity.y) < 0.1;

    if (isGrounded) {
      canJump.current = true;
    }

    // If input or movement is locked, stop horizontal movement but preserve gravity.
    // This allows battle ally focus to keep yaw rotation while freezing position.
    if (disableMovement || inputState.disabled || inputState.movementLocked) {
      body.setLinvel({ x: 0, y: 0, z: 0 }, true);

      // Still sync camera position
      const position = body.translation();
      camera.position.set(position.x, position.y + cameraHeight, position.z);
      updatePlayerPosition(position.x, position.y, position.z);
      return;
    }

    // Get camera forward direction (horizontal only)
    camera.getWorldDirection(_forward);
    _forward.y = 0;
    _forward.normalize();

    // Get right direction
    _right.crossVectors(_forward, _up);

    // Calculate movement direction from all active input sources
    _moveDirection.set(0, 0, 0);

    // Keyboard input (WASD / arrows)
    if (moveState.current.forward) {
      _moveDirection.add(_forward);
    }
    if (moveState.current.backward) {
      _moveDirection.sub(_forward);
    }
    if (moveState.current.right) {
      _moveDirection.add(_right);
    }
    if (moveState.current.left) {
      _moveDirection.sub(_right);
    }

    // Joystick input (additive, -1 to 1)
    if (inputState.move.x !== 0 || inputState.move.y !== 0) {
      _moveDirection.addScaledVector(_right, inputState.move.x);
      _moveDirection.addScaledVector(_forward, -inputState.move.y);
    }

    if (_moveDirection.length() > 0) {
      _moveDirection.normalize();
    }

    // Consume mobile jump (探索页关闭重力后跳跃无意义，避免误触）
    if (inputState.jump) {
      inputState.jump = false;
    }

    // Sprint multiplier (mobile run button)
    const speed = inputState.run ? moveSpeed * 2 : moveSpeed;

    // 仅水平速度；RigidBody gravityScale=0，不依赖地板碰撞，杜绝一直下坠
    body.setLinvel(
      {
        x: _moveDirection.x * speed,
        y: 0,
        z: _moveDirection.z * speed,
      },
      true,
    );

    // Sync camera position with rigid body (eye height offset)
    const position = body.translation();

    camera.position.set(position.x, position.y + cameraHeight, position.z);

    // Update shared player state for boundary editor
    updatePlayerPosition(position.x, position.y, position.z);
  });

  return (
    <RigidBody
      colliders={false}
      gravityScale={0}
      lockRotations
      mass={1}
      position={startPosition}
      ref={rigidBodyRef}
      type="dynamic"
    >
      {/* Capsule collider: half-height 0.5, radius 0.3 */}
      <CapsuleCollider args={[0.5, 0.3]} />
    </RigidBody>
  );
}
