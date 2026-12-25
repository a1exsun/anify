import { Canvas } from "@react-three/fiber";
import { Physics } from "@react-three/rapier";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { useAppI18n } from "@/i18n/useAppI18n";
import { isMobileDevice } from "../../lib/deviceDetect";

import { BoundaryCursor } from "./BoundaryCursor";
import { BoundaryEditor } from "./BoundaryEditor";
import { CameraController } from "./CameraController";
import { DemandRenderingController } from "./DemandRenderingController";
import { InteractionPointDisplay } from "./InteractionPointDisplay";
import { InteractionPointEditor } from "./InteractionPointEditor";
import { Interactable } from "./InteractionSystem";
import { PlayerController } from "./PlayerController";
import { SplatMeshComponent } from "./SplatMeshComponent";
import { SceneFpsCounter } from "./SceneFpsCounter";
import type { BoundaryPoint, InteractionCallbacks, InteractionPoint, SceneConfig } from "./types";
import { WallColliders } from "./WallColliders";
import { setInteractPressed } from "./inputState";

interface BoundaryEditorConfig {
  closed: boolean;
  points: BoundaryPoint[];
}

interface InteractionPointEditorConfig {
  /** 是否启用编辑模式 */
  enabled: boolean;
  /** 地面Y坐标，用于垂直线和地面光圈 */
  groundY?: number;
}

interface InteractionPointDisplayConfig {
  /** 编辑时可临时关闭墙体遮挡 */
  disableWallOcclusion?: boolean;
  /** 地面Y坐标，用于光圈位置 */
  groundY?: number;
  /** 交互回调，传递点ID和完整的交互点数据 */
  onInteract?: (pointId: string, point: InteractionPoint) => void;
  /** 要显示的交互点列表 */
  points: InteractionPoint[];
}

interface GaussSplattingSceneProps {
  showFps?: boolean;
  /** Optional boundary editor configuration for editing mode */
  boundaryEditor?: BoundaryEditorConfig;
  callbacks?: InteractionCallbacks;
  /**
   * 摄像机相对于玩家的高度偏移
   * Camera height offset from player position (eye level)
   */
  cameraHeight?: number;
  /** Camera field of view */
  fov?: number;
  config: SceneConfig;
  /** 显示半透明调试墙面 */
  debugWalls?: boolean;
  /** 地面Y坐标，用于调试墙面截断和发光边界 */
  groundY?: number;
  /** 玩家初始位置 */
  startPosition?: [number, number, number];
  /** 交互点显示配置 */
  interactionPointDisplay?: InteractionPointDisplayConfig;
  /** 交互点编辑器配置 */
  interactionPointEditor?: InteractionPointEditorConfig;
  /** Initial pitch in radians */
  initialPitch?: number;
  /** Initial yaw in radians (0 means facing -Z) */
  initialYaw?: number;
  /** Called when the 100k preview mesh finishes loading */
  onPreviewLoaded?: () => void;
  /** Called when the full-quality mesh finishes loading */
  onFullLoaded?: () => void;
  /** Apply stylised point-cloud shader to the preview mesh */
  previewPointEffect?: boolean;
  /** 100k preview URL for progressive loading */
  previewUrl?: string;
  /** When true, disable free camera and player control input */
  staticCamera?: boolean;
  style?: React.CSSProperties;
}

function InputStateBridge() {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!event.isTrusted || event.code !== "KeyE") {
        return;
      }
      setInteractPressed(true);
    };

    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code !== "KeyE") {
        return;
      }
      setInteractPressed(false);
    };

    const onBlur = () => {
      setInteractPressed(false);
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);

    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      setInteractPressed(false);
    };
  }, []);

  return null;
}

export function GaussSplattingScene({ boundaryEditor, callbacks, cameraHeight, config, debugWalls = false, fov, groundY, interactionPointDisplay, interactionPointEditor, initialPitch, initialYaw, onPreviewLoaded, onFullLoaded, previewPointEffect, previewUrl, startPosition, staticCamera = false, style, showFps = false }: GaussSplattingSceneProps) {
  const fpsOutput = useRef<HTMLOutputElement>(null);
  const { t } = useAppI18n();
  const isMobile = useMemo(() => isMobileDevice(), []);
  const [sceneLoadError, setSceneLoadError] = useState<string | null>(null);
  const effectiveFov = fov ?? (isMobile ? 75 : 65);
  const initialCameraY = (startPosition?.[1] ?? 1) + (cameraHeight ?? 0.8);
  const handleSceneLoadError = useCallback((error: Error) => {
    setSceneLoadError(error.message);
  }, []);

  return (
    <div
      style={{
        background: "#000",
        height: "100%",
        left: 0,
        position: "absolute",
        top: 0,
        touchAction: "none",
        width: "100%",
        zIndex: 0,
        ...style,
      }}
    >
      <InputStateBridge />
      {sceneLoadError ? (
        <div className="pointer-events-auto fixed inset-0 z-[1200] flex items-center justify-center bg-black/75 px-5 text-white">
          <div className="w-full max-w-sm rounded-2xl border border-white/15 bg-black/70 p-5 text-center shadow-2xl">
            <p className="text-base font-semibold">{t("scene.error.title")}</p>
            <p className="mt-2 text-base leading-6 text-white/70">{sceneLoadError}</p>
            <button
              className="mt-4 w-full rounded-2xl border border-white/20 bg-white/10 px-4 py-3 text-base font-medium text-white"
              data-testid="scene-error-retry"
              onClick={() => window.location.reload()}
              type="button"
            >
              {t("scene.error.retry")}
            </button>
          </div>
        </div>
      ) : null}
      <Canvas
        camera={{ far: 1000, fov: effectiveFov, near: 0.1, position: [startPosition?.[0] ?? 0, initialCameraY, startPosition?.[2] ?? 0] }}
        frameloop="always"
        gl={{
          alpha: false,
          antialias: false,
          depth: true,
          powerPreference: "high-performance",
          stencil: false,
        }}
      >
        {/* 按需渲染控制器 - 场景静止时暂停渲染 */}
        <DemandRenderingController isMobile={isMobile} />
        {showFps && <SceneFpsCounter output={fpsOutput} />}

        <Suspense fallback={null}>
          {/* Gaussian Splatting Background */}
          <SplatMeshComponent
            url={config.splatUrl}
            previewUrl={previewUrl}
            previewPointEffect={previewPointEffect}
            onError={handleSceneLoadError}
            onPreviewLoaded={() => {
              setSceneLoadError(null);
              onPreviewLoaded?.();
            }}
            onFullLoaded={() => {
              setSceneLoadError(null);
              onFullLoaded?.();
            }}
          />

          <Physics gravity={[0, -9.81, 0]}>
            <WallColliders
              config={config.walls ?? { floorY: Number.isFinite(groundY) ? groundY! : 0, defaultHeight: 3, walls: [] }}
              debug={debugWalls}
              groundY={groundY}
            />

            {/* Player Controller with Physics */}
            <PlayerController cameraHeight={cameraHeight} disableMovement={staticCamera} startPosition={startPosition} />

            {/* Interactable Objects */}
            {config.interactables.map((obj) => (
              <Interactable
                key={obj.id}
                modelUrl={obj.modelUrl}
                onEnter={() => callbacks?.onEnter?.(obj.id)}
                onExit={() => callbacks?.onExit?.(obj.id)}
                onInteract={() => callbacks?.onInteract?.(obj.id)}
                position={obj.position}
                rotation={obj.rotation}
                scale={obj.scale}
                triggerDistance={obj.triggerDistance}
              />
            ))}
          </Physics>

          {/* Camera Controls for mouse/touch look (locked in static camera mode) */}
          <CameraController
            initialPitch={initialPitch}
            initialYaw={initialYaw}
            locked={staticCamera}
            resetToken={config.splatUrl}
          />

          {/* Boundary Editor visualization */}
          {boundaryEditor && (
            <>
              <BoundaryCursor groundY={groundY ?? config.walls?.floorY ?? 0} />
              <BoundaryEditor
                closed={boundaryEditor.closed}
                points={boundaryEditor.points}
              />
            </>
          )}

          {/* Interaction Point Editor (配置模式下的光标) */}
          {interactionPointEditor?.enabled && <InteractionPointEditor groundY={interactionPointEditor.groundY} />}

          {/* Interaction Point Display (显示已保存的交互点) */}
          {interactionPointDisplay && (
            <InteractionPointDisplay
              disableWallOcclusion={interactionPointDisplay.disableWallOcclusion}
              groundY={interactionPointDisplay.groundY}
              onInteract={interactionPointDisplay.onInteract}
              points={interactionPointDisplay.points}
              showEditorGuides={interactionPointEditor?.enabled}
              wallConfig={config.walls}
            />
          )}
        </Suspense>
      </Canvas>
      {showFps && createPortal(
        <output
          ref={fpsOutput}
          aria-label="FPS"
          aria-live="off"
          data-testid="scene-fps"
          style={{ position: 'fixed', right: 'max(8px, env(safe-area-inset-right))', bottom: 'max(8px, env(safe-area-inset-bottom))', zIndex: 10000, color: '#00ff00', fontSize: "var(--text-base)", lineHeight: 1, fontFamily: 'monospace', pointerEvents: 'none' }}
        >— FPS</output>,
        document.body,
      )}

    </div>
  );
}

// Re-export utilities
export { boundaryToWalls } from "./boundaryUtils";
export { setInputDisabled, setPitchLocked } from "./inputState";
export { getBoundaryCursorPosition, getCursorWorldPosition } from "./editorCursorState";
export { getPlayerPosition } from "./playerState";
export { getCameraOrientation } from "./cameraState";

// Re-export types for convenience
export type {
  BoundaryConfig,
  BoundaryPoint,
  DialogContent,
  InteractableConfig,
  InteractionAction,
  InteractionActionType,
  InteractionCallbacks,
  InteractionPoint,
  InteractionPointConfig,
  InteractionPointSvgIcon,
  PanelActionType,
  SceneConfig,
  SceneSwitchConfig,
  Wall,
  WallConfig,
} from "./types";
