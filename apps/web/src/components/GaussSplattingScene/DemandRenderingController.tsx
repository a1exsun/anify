import { useFrame } from "@react-three/fiber";
import { useEffect, useRef } from "react";

import { hasUserInput } from "../../lib/sceneActivity";

import { inputState, setSceneIdle } from "./inputState";

/**
 * 场景活动状态控制器
 *
 * 监测用户输入，空闲时将 sceneIdle 标记为 true。
 * SplatMeshComponent 根据此标记决定是否跳过 update()，节省 GPU 排序开销。
 * R3F 始终以 frameloop="always" 渲染，交互点动画等不受影响。
 */
export function DemandRenderingController({ isMobile = false }: { isMobile?: boolean }) {
  // 追踪上一帧是否有输入
  const hadInputLastFrame = useRef(false);
  // 追踪键盘状态 — O(1) active count instead of O(n) Object.values scan
  const keyState = useRef<Record<string, boolean>>({});
  const activeKeyCount = useRef(0);
  // 追踪鼠标/触摸拖拽状态
  const isDragging = useRef(false);
  const isTouching = useRef(false);
  // 静止帧计数器（连续多帧无活动后标记为空闲）
  const idleFrameCount = useRef(0);
  // 静止阈值（连续多少帧无活动后标记空闲）
  const IDLE_THRESHOLD = 30;
  // FPS logging
  const fpsFrameCount = useRef(0);
  const fpsLastLogTime = useRef(performance.now());

  // 监听键盘事件
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!keyState.current[e.code]) {
        keyState.current[e.code] = true;
        activeKeyCount.current += 1;
      }
      idleFrameCount.current = 0;
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (keyState.current[e.code]) {
        keyState.current[e.code] = false;
        activeKeyCount.current -= 1;
      }
    };

    const onMouseDown = () => {
      isDragging.current = true;
      idleFrameCount.current = 0;
    };

    const onMouseUp = () => {
      isDragging.current = false;
    };

    const onMouseMove = () => {
      if (isDragging.current) {
        idleFrameCount.current = 0;
      }
    };

    const onTouchStart = () => {
      isTouching.current = true;
      idleFrameCount.current = 0;
    };

    const onTouchMove = () => {
      idleFrameCount.current = 0;
    };

    const onTouchEnd = () => {
      isTouching.current = false;
    };

    if (isMobile) {
      // Mobile: only touch events
      window.addEventListener("touchstart", onTouchStart);
      window.addEventListener("touchmove", onTouchMove);
      window.addEventListener("touchend", onTouchEnd);
      window.addEventListener("touchcancel", onTouchEnd);
    } else {
      // Desktop: keyboard + mouse events
      window.addEventListener("keydown", onKeyDown);
      window.addEventListener("keyup", onKeyUp);
      window.addEventListener("mousedown", onMouseDown);
      window.addEventListener("mouseup", onMouseUp);
      window.addEventListener("mousemove", onMouseMove);
    }

    return () => {
      if (isMobile) {
        window.removeEventListener("touchstart", onTouchStart);
        window.removeEventListener("touchmove", onTouchMove);
        window.removeEventListener("touchend", onTouchEnd);
        window.removeEventListener("touchcancel", onTouchEnd);
      } else {
        window.removeEventListener("keydown", onKeyDown);
        window.removeEventListener("keyup", onKeyUp);
        window.removeEventListener("mousedown", onMouseDown);
        window.removeEventListener("mouseup", onMouseUp);
        window.removeEventListener("mousemove", onMouseMove);
      }
    };
  }, [isMobile]);

  useFrame(() => {
    fpsFrameCount.current++;
    const now = performance.now();
    if (now - fpsLastLogTime.current >= 2000) {
      fpsFrameCount.current = 0;
      fpsLastLogTime.current = now;
    }

    const hasInput = hasUserInput(inputState);
    const hasKeyPressed = activeKeyCount.current > 0;

    // 判断是否有用户活动
    const isActive =
      hasInput || // 有摇杆输入
      hadInputLastFrame.current || // 上一帧有输入（平滑过渡）
      hasKeyPressed || // 有键盘按下
      isDragging.current || // 鼠标拖拽中
      isTouching.current; // 触摸拖拽中

    hadInputLastFrame.current = hasInput;

    if (isActive) {
      // 活跃状态，重置计数器
      idleFrameCount.current = 0;
      setSceneIdle(false);
    } else {
      // 非活跃状态，增加计数器
      idleFrameCount.current += 1;

      // 达到阈值后标记为空闲（SplatMesh 跳过 update 以节省 GPU 排序）
      if (idleFrameCount.current >= IDLE_THRESHOLD) {
        setSceneIdle(true);
      }
    }
  });

  return null;
}
