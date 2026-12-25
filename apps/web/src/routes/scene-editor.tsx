import { createFileRoute } from "@tanstack/react-router";
import { lazy, Suspense, useEffect } from "react";

import type { WallConfig } from "@/components/GaussSplattingScene";
import { SceneEditorPanel } from "@/components/SceneEditor/SceneEditorPanel";
import {
  buildSceneEditorDraft,
  useSceneEditorStore,
  type SceneEditorTargets,
} from "@/components/SceneEditor/useSceneEditorStore";
import { metaPointToComponent } from "@/components/SceneEditor/converters";
import { useSceneEditorKeyboard } from "@/components/SceneEditor/useSceneEditorKeyboard";
import { getExploreProgressiveSplatTargets } from "@/lib/sceneUrlHelper";
import type { SceneConfig } from "@/types/world-metadata";

const GaussSplattingScene = lazy(async () => ({ default: (await import("@/components/GaussSplattingScene")).GaussSplattingScene }));

const DEG_TO_RAD = Math.PI / 180;
const PLAYER_REST_OFFSET = 0.9;

interface SceneEditorSearch {
  parentOrigin?: string;
}

interface LoadScenePayload {
  worldId: string;
  sceneId: string;
  scene: SceneConfig;
  sceneTargets?: SceneEditorTargets;
}

export const Route = createFileRoute("/scene-editor")({
  component: SceneEditorPage,
  validateSearch: (search: Record<string, unknown>): SceneEditorSearch => ({
    parentOrigin:
      typeof search.parentOrigin === "string" ? search.parentOrigin : undefined,
  }),
});

function isLoadScenePayload(value: unknown): value is LoadScenePayload {
  if (!value || typeof value !== "object") return false;
  const payload = value as Partial<LoadScenePayload>;
  return (
    typeof payload.worldId === "string"
    && typeof payload.sceneId === "string"
    && !!payload.scene
    && typeof payload.scene === "object"
    && payload.scene.id === payload.sceneId
    && typeof payload.scene.splatUrl === "string"
  );
}

function SceneEditorPage() {
  const { parentOrigin } = Route.useSearch();
  const editor = useSceneEditorStore();
  useSceneEditorKeyboard();

  useEffect(() => {
    if (!parentOrigin || window.parent === window) return;

    const handleMessage = (event: MessageEvent) => {
      if (
        event.source !== window.parent
        || event.origin !== parentOrigin
        || event.data?.type !== "LOAD_SCENE"
        || !isLoadScenePayload(event.data.payload)
      ) {
        return;
      }
      const payload = event.data.payload;
      editor.open(
        payload.worldId,
        payload.sceneId,
        payload.scene,
        payload.sceneTargets,
      );
    };

    window.addEventListener("message", handleMessage);
    window.parent.postMessage({ type: "SCENE_EDITOR_READY" }, parentOrigin);
    return () => {
      window.removeEventListener("message", handleMessage);
      editor.close();
    };
  }, [editor.close, editor.open, parentOrigin]);

  const scene = buildSceneEditorDraft(editor);
  if (!parentOrigin) {
    return <EditorStatus message="Studio parent origin is missing." />;
  }
  if (!scene) {
    return <EditorStatus message="Waiting for Studio scene data…" />;
  }

  const walls: WallConfig = {
    defaultHeight: editor.draftWalls[0]?.height ?? 3,
    floorY: editor.draftFloorY,
    walls: editor.draftWalls.map((wall, index) => ({
      id: `wall-${index}`,
      start: [wall.start.x, wall.start.z],
      end: [wall.end.x, wall.end.z],
      height: wall.height,
    })),
  };
  const interactionPoints = editor.draftInteractionPoints.map(metaPointToComponent);
  const cameraHeight =
    editor.activeMode === "groundY"
      ? editor.draftGroundY - editor.draftFloorY - PLAYER_REST_OFFSET
      : editor.draftCameraHeight;
  const urls = getExploreProgressiveSplatTargets(scene.splatUrl, scene.id);

  return (
    <div className="fixed inset-0 overflow-hidden bg-black">
      <Suspense fallback={null}>
        <GaussSplattingScene
          key={scene.splatUrl}
          cameraHeight={cameraHeight}
          config={{ splatUrl: urls.full, walls, interactables: [] }}
          previewUrl={urls.preview}
          previewPointEffect
          groundY={editor.draftGroundY}
          startPosition={editor.draftStartPosition}
          initialYaw={editor.draftSpawnRotation * DEG_TO_RAD}
          initialPitch={editor.draftSpawnPitch * DEG_TO_RAD}
          debugWalls={
            editor.showDebugWalls
            || (editor.activeMode === "boundary" && editor.boundaryPoints.length > 2)
          }
          boundaryEditor={
            editor.activeMode === "boundary"
              ? {
                  closed: editor.boundaryClosed,
                  points: editor.boundaryPoints,
                }
              : undefined
          }
          interactionPointDisplay={{
            points: interactionPoints,
            groundY: editor.draftGroundY,
            disableWallOcclusion: editor.activeMode === "interactionPoints",
            onInteract: (pointId) => editor.selectPoint(pointId),
          }}
          interactionPointEditor={{
            enabled:
              editor.activeMode === "interactionPoints"
              || editor.activeMode === "boundary",
            groundY: editor.draftGroundY,
          }}
        />
      </Suspense>
      <SceneEditorPanel />
    </div>
  );
}

function EditorStatus({ message }: { message: string }) {
  return (
    <div className="fixed inset-0 flex items-center justify-center bg-black text-base text-white/70">
      {message}
    </div>
  );
}
