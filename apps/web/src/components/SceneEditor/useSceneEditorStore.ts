import { create } from "zustand";

import { boundaryToWalls } from "@/components/GaussSplattingScene/boundaryUtils";
import { getCameraOrientation } from "@/components/GaussSplattingScene/cameraState";
import { getBoundaryCursorPosition, getCursorWorldPosition } from "@/components/GaussSplattingScene/editorCursorState";
import { setPitchLocked } from "@/components/GaussSplattingScene/inputState";
import { getPlayerPosition } from "@/components/GaussSplattingScene/playerState";
import type { BoundaryPoint } from "@/components/GaussSplattingScene/types";
import type { SceneConfig, SceneInteractionPoint, WallSegment } from "@/types/world-metadata";

import { wallConfigToSegments } from "./converters";

export type EditorMode = "none" | "boundary" | "initialCamera" | "cameraHeight" | "groundY" | "interactionPoints";

type MetaActionType = "panel" | "scene-switch";

export interface SceneEditorTargets {
  adventure: string[];
}

interface PendingPointForm {
  name: string;
  radius: string;
  svgIcon: string;
  actionType: MetaActionType;
  actionTarget: string;
  position: [number, number, number] | null;
}

const defaultPendingForm: PendingPointForm = {
  name: "",
  radius: "1",
  svgIcon: "door",
  actionType: "scene-switch",
  actionTarget: "",
  position: null,
};

const generatePointId = () =>
  `point_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

function resolveDraftStartPosition(scene: SceneConfig): [number, number, number] {
  return [
    scene.spawnPosition?.x ?? 0,
    scene.spawnPosition?.y ?? 0,
    scene.spawnPosition?.z ?? 0,
  ];
}

function resolveDraftCameraHeight(scene: SceneConfig): number {
  if (scene.cameraHeight !== undefined) {
    return scene.cameraHeight;
  }
  return scene.floorY + 0.88;
}

interface SceneEditorDraftState {
  originalScene: SceneConfig | null;
  draftWalls: WallSegment[];
  draftInteractionPoints: SceneInteractionPoint[];
  draftStartPosition: [number, number, number];
  draftSpawnPitch: number;
  draftSpawnRotation: number;
  draftCameraHeight: number;
  draftGroundY: number;
  draftFloorY: number;
}

export function buildSceneEditorDraft(state: SceneEditorDraftState): SceneConfig | null {
  if (!state.originalScene) return null;
  return {
    id: state.originalScene.id,
    name: state.originalScene.name,
    description: state.originalScene.description,
    splatUrl: state.originalScene.splatUrl,
    spawnPosition: {
      x: state.draftStartPosition[0],
      y: state.draftStartPosition[1],
      z: state.draftStartPosition[2],
    },
    spawnRotation: state.draftSpawnRotation,
    spawnPitch: state.draftSpawnPitch,
    floorY: state.draftFloorY,
    cameraHeight: state.draftCameraHeight,
    groundY: state.draftGroundY,
    walls: state.draftWalls,
    interactionPoints: state.draftInteractionPoints,
    ambientLight: state.originalScene.ambientLight,
    skybox: state.originalScene.skybox,
  };
}

async function saveThroughStudioParent(
  worldId: string,
  sceneId: string,
  scene: SceneConfig,
): Promise<void> {
  if (window.parent === window) {
    throw new Error("Scene edits must be saved from the Studio iframe.");
  }
  const parentOrigin = new URLSearchParams(window.location.search).get("parentOrigin");
  if (!parentOrigin) throw new Error("Studio parent origin is missing.");
  const requestId = crypto.randomUUID();

  await new Promise<void>((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      window.removeEventListener("message", handleResult);
      reject(new Error("Studio did not confirm the scene save in time."));
    }, 30_000);
    function handleResult(event: MessageEvent) {
      if (
        event.source !== window.parent
        || event.origin !== parentOrigin
        || event.data?.type !== "SCENE_SAVE_RESULT"
        || event.data?.requestId !== requestId
      ) {
        return;
      }
      window.clearTimeout(timeout);
      window.removeEventListener("message", handleResult);
      if (event.data.ok === true) resolve();
      else reject(new Error(event.data.error || "Studio rejected the scene save."));
    }
    window.addEventListener("message", handleResult);
    window.parent.postMessage(
      { type: "SCENE_SAVE_REQUEST", requestId, payload: { worldId, sceneId, scene } },
      parentOrigin,
    );
  });
}

interface SceneEditorState {
  // Core
  isOpen: boolean;
  activeMode: EditorMode;
  showDebugWalls: boolean;

  // Scene reference
  worldId: string;
  sceneId: string;
  originalScene: SceneConfig | null;
  sceneTargets: SceneEditorTargets;

  // Draft values (metadata types)
  draftWalls: WallSegment[];
  draftInteractionPoints: SceneInteractionPoint[];
  draftStartPosition: [number, number, number];
  draftSpawnPitch: number;
  draftSpawnRotation: number;
  draftCameraHeight: number;
  draftGroundY: number;
  draftFloorY: number;

  // Boundary sub-state
  boundaryPoints: BoundaryPoint[];
  boundaryClosed: boolean;
  savedWallsBeforeBoundary: WallSegment[] | null;

  // Interaction point sub-state
  editingPointId: string | null;
  pendingForm: PendingPointForm;

  // Save status
  isSaving: boolean;
  lastSaveError: string | null;
  lastSaveTime: number | null;

  // Actions
  open: (
    worldId: string,
    sceneId: string,
    scene: SceneConfig,
    sceneTargets?: SceneEditorTargets,
  ) => void;
  close: () => void;
  setMode: (mode: EditorMode) => void;
  toggleDebugWalls: () => void;

  // Boundary actions
  startBoundaryEdit: () => void;
  addBoundaryPoint: () => void;
  undoBoundaryPoint: () => void;
  completeBoundary: () => boolean;
  applyBoundary: () => void;
  cancelBoundary: () => void;

  // Camera/Ground actions
  startInitialCameraEdit: () => void;
  captureCurrentCamera: () => void;
  applyInitialCamera: () => void;
  cancelInitialCamera: () => void;
  adjustCameraHeight: (delta: number) => void;
  applyCameraHeight: () => void;
  cancelCameraHeight: () => void;
  adjustGroundY: (delta: number) => void;
  applyGroundY: () => void;
  cancelGroundY: () => void;

  // Interaction point actions
  startInteractionEdit: () => void;
  addInteractionPoint: () => void;
  selectPoint: (pointId: string) => void;
  updatePendingForm: (updates: Partial<PendingPointForm>) => void;
  moveEditingPointToCursor: () => void;
  updateEditingPoint: () => void;
  deleteEditingPoint: () => void;
  cancelEditingPoint: () => void;
  undoLastPoint: () => void;
  applyInteractionPoints: () => void;
  cancelInteractionPoints: () => void;

  // Save
  saveToFile: () => Promise<boolean>;
}

export const useSceneEditorStore = create<SceneEditorState>((set, get) => ({
  // Initial state
  isOpen: false,
  activeMode: "none",
  showDebugWalls: false,
  worldId: "",
  sceneId: "",
  originalScene: null,
  sceneTargets: { adventure: [] },
  draftWalls: [],
  draftInteractionPoints: [],
  draftStartPosition: [0, 0, 0],
  draftSpawnPitch: 0,
  draftSpawnRotation: 0,
  draftCameraHeight: 0.88,
  draftGroundY: 0,
  draftFloorY: 0,
  boundaryPoints: [],
  boundaryClosed: false,
  savedWallsBeforeBoundary: null,
  editingPointId: null,
  pendingForm: { ...defaultPendingForm },
  isSaving: false,
  lastSaveError: null,
  lastSaveTime: null,

  open: (worldId, sceneId, scene, sceneTargets = { adventure: [] }) => {
    const state = get();
    const isSameScene = state.worldId === worldId && state.sceneId === sceneId;
    const keepDraft = isSameScene && state.draftInteractionPoints.length > 0;
    set({
      isOpen: true,
      activeMode: "none",
      worldId,
      sceneId,
      originalScene: scene,
      sceneTargets,
      draftWalls: keepDraft ? state.draftWalls : [...scene.walls],
      draftInteractionPoints: keepDraft
        ? state.draftInteractionPoints
        : scene.interactionPoints.filter(
          (point) => point.action.type === "scene-switch" || (point.action.type === "panel" && point.action.panel === "shop"),
        ),
      draftStartPosition: keepDraft ? state.draftStartPosition : resolveDraftStartPosition(scene),
      draftSpawnRotation: keepDraft ? state.draftSpawnRotation : (scene.spawnRotation ?? 0),
      draftSpawnPitch: keepDraft ? state.draftSpawnPitch : (scene.spawnPitch ?? 0),
      draftCameraHeight: keepDraft ? state.draftCameraHeight : resolveDraftCameraHeight(scene),
      draftGroundY: keepDraft ? state.draftGroundY : (scene.groundY ?? scene.floorY),
      draftFloorY: keepDraft ? state.draftFloorY : scene.floorY,
      boundaryPoints: [],
      boundaryClosed: false,
      savedWallsBeforeBoundary: null,
      editingPointId: null,
      pendingForm: { ...defaultPendingForm },
      lastSaveError: null,
      lastSaveTime: null,
    });
  },

  close: () => {
    setPitchLocked(false);
    set({
      isOpen: false,
      activeMode: "none",
      editingPointId: null,
    });
    // 保留 worldId、sceneId、originalScene、draft* 以便关闭后仍显示已配内容，下次打开同场景可继续编辑
  },

  setMode: (mode) => {
    setPitchLocked(mode === "groundY");
    set({ activeMode: mode });
  },

  toggleDebugWalls: () => set((s) => ({ showDebugWalls: !s.showDebugWalls })),

  // --- Initial Camera ---
  startInitialCameraEdit: () => set({ activeMode: "initialCamera" }),

  captureCurrentCamera: () => {
    const pos = getPlayerPosition();
    const orientation = getCameraOrientation();
    set({
      draftStartPosition: [
        Math.round(pos.x * 1000) / 1000,
        Math.round(pos.y * 1000) / 1000,
        Math.round(pos.z * 1000) / 1000,
      ],
      draftSpawnRotation: Math.round((orientation.yaw * 180 / Math.PI) * 100) / 100,
      draftSpawnPitch: Math.round((orientation.pitch * 180 / Math.PI) * 100) / 100,
    });
  },

  applyInitialCamera: () => set({ activeMode: "none" }),

  cancelInitialCamera: () =>
    set((s) => ({
      draftStartPosition: s.originalScene
        ? resolveDraftStartPosition(s.originalScene)
        : s.draftStartPosition,
      draftSpawnRotation: s.originalScene
        ? (s.originalScene.spawnRotation ?? 0)
        : s.draftSpawnRotation,
      draftSpawnPitch: s.originalScene
        ? (s.originalScene.spawnPitch ?? 0)
        : s.draftSpawnPitch,
      activeMode: "none",
    })),

  // --- Boundary ---
  startBoundaryEdit: () =>
    set((s) => ({
      activeMode: "boundary",
      savedWallsBeforeBoundary: [...s.draftWalls],
      draftWalls: [], // Clear walls so player can walk freely
      boundaryPoints: [],
      boundaryClosed: false,
    })),

  addBoundaryPoint: () => {
    const { boundaryClosed } = get();
    if (boundaryClosed) return;
    const pos = getBoundaryCursorPosition();
    if (!pos) return; // 射线无交点时不添加
    set((s) => ({
      boundaryPoints: [
        ...s.boundaryPoints,
        { id: generatePointId(), x: pos.x, z: pos.z },
      ],
    }));
  },

  undoBoundaryPoint: () =>
    set((s) => ({
      boundaryPoints: s.boundaryPoints.slice(0, -1),
      boundaryClosed: false,
    })),

  completeBoundary: () => {
    const { boundaryPoints } = get();
    if (boundaryPoints.length < 3) return false;
    set({ boundaryClosed: true });
    return true;
  },

  applyBoundary: () => {
    const { boundaryPoints, draftFloorY, savedWallsBeforeBoundary } = get();
    const wallHeight = savedWallsBeforeBoundary?.[0]?.height ?? 3;
    const componentWallConfig = boundaryToWalls({
      floorY: draftFloorY,
      points: boundaryPoints,
      wallHeight,
    });
    const metaWalls = wallConfigToSegments(componentWallConfig);
    set({
      draftWalls: metaWalls,
      activeMode: "none",
      savedWallsBeforeBoundary: null,
      boundaryPoints: [],
      boundaryClosed: false,
    });
  },

  cancelBoundary: () =>
    set((s) => ({
      draftWalls: s.savedWallsBeforeBoundary ?? s.draftWalls,
      activeMode: "none",
      savedWallsBeforeBoundary: null,
      boundaryPoints: [],
      boundaryClosed: false,
    })),

  // --- Camera Height ---
  adjustCameraHeight: (delta) =>
    set((s) => ({
      draftCameraHeight: Math.round((Math.max(-10, Math.min(10, s.draftCameraHeight + delta))) * 100) / 100,
    })),

  applyCameraHeight: () => set({ activeMode: "none" }),

  cancelCameraHeight: () =>
    set((s) => ({
      draftCameraHeight: s.originalScene
        ? resolveDraftCameraHeight(s.originalScene)
        : s.draftCameraHeight,
      activeMode: "none",
    })),

  // --- Ground Y ---
  adjustGroundY: (delta) =>
    set((s) => ({
      draftGroundY: Math.round((Math.max(-20, Math.min(10, s.draftGroundY + delta))) * 100) / 100,
    })),

  applyGroundY: () => {
    setPitchLocked(false);
    set({ activeMode: "none" });
  },

  cancelGroundY: () => {
    setPitchLocked(false);
    set((s) => ({
      draftGroundY: s.originalScene
        ? (s.originalScene.groundY ?? s.originalScene.floorY)
        : s.draftGroundY,
      activeMode: "none",
    }));
  },

  // --- Interaction Points ---
  startInteractionEdit: () =>
    set({
      activeMode: "interactionPoints",
      editingPointId: null,
      pendingForm: { ...defaultPendingForm },
    }),

  addInteractionPoint: () => {
    const { pendingForm } = get();
    const pos = getCursorWorldPosition();

    const newPoint: SceneInteractionPoint = {
      id: generatePointId(),
      name: pendingForm.name || `Point ${Date.now()}`,
      position: { x: pos[0], y: pos[1], z: pos[2] },
      radius: parseFloat(pendingForm.radius) || 1,
      svgIcon: (pendingForm.svgIcon as SceneInteractionPoint["svgIcon"]) || 'door',
      action: buildMetaAction(pendingForm),
    };

    set((s) => ({
      draftInteractionPoints: [...s.draftInteractionPoints, newPoint],
    }));
  },

  selectPoint: (pointId) => {
    const { draftInteractionPoints } = get();
    const point = draftInteractionPoints.find((p) => p.id === pointId);
    if (!point) return;

    const target = point.action.type === "scene-switch" ? point.action.target ?? "" : "";

    set({
      editingPointId: pointId,
      pendingForm: {
        name: point.name,
        radius: String(point.radius),
        svgIcon: point.svgIcon,
        actionType: point.action.type,
        actionTarget: target,
        position: [point.position.x, point.position.y, point.position.z],
      },
    });
  },

  updatePendingForm: (updates) =>
    set((s) => ({ pendingForm: { ...s.pendingForm, ...updates } })),

  moveEditingPointToCursor: () => {
    const { editingPointId } = get();
    if (!editingPointId) return;

    const [x, y, z] = getCursorWorldPosition();
    set((s) => ({
      pendingForm: {
        ...s.pendingForm,
        position: [x, y, z],
      },
    }));
  },

  updateEditingPoint: () => {
    const { editingPointId, pendingForm } = get();
    if (!editingPointId) return;

    set((s) => ({
      draftInteractionPoints: s.draftInteractionPoints.map((p) => {
        if (p.id !== editingPointId) return p;
        return {
          ...p,
          name: pendingForm.name || p.name,
          position: {
            x: pendingForm.position?.[0] ?? p.position.x,
            y: pendingForm.position?.[1] ?? p.position.y,
            z: pendingForm.position?.[2] ?? p.position.z,
          },
          radius: parseFloat(pendingForm.radius) || p.radius,
          svgIcon: (pendingForm.svgIcon as SceneInteractionPoint["svgIcon"]) || 'door',
          action: buildMetaAction(pendingForm),
        };
      }),
      editingPointId: null,
      pendingForm: { ...defaultPendingForm },
    }));
  },

  deleteEditingPoint: () => {
    const { editingPointId } = get();
    if (!editingPointId) return;
    set((s) => ({
      draftInteractionPoints: s.draftInteractionPoints.filter(
        (p) => p.id !== editingPointId,
      ),
      editingPointId: null,
      pendingForm: { ...defaultPendingForm },
    }));
  },

  cancelEditingPoint: () =>
    set({ editingPointId: null, pendingForm: { ...defaultPendingForm } }),

  undoLastPoint: () =>
    set((s) => ({
      draftInteractionPoints: s.draftInteractionPoints.slice(0, -1),
    })),

  applyInteractionPoints: () =>
    set({ activeMode: "none", editingPointId: null, pendingForm: { ...defaultPendingForm } }),

  cancelInteractionPoints: () =>
    set((s) => ({
      draftInteractionPoints: s.originalScene
        ? [...s.originalScene.interactionPoints]
        : s.draftInteractionPoints,
      activeMode: "none",
      editingPointId: null,
      pendingForm: { ...defaultPendingForm },
    })),

  // --- Save ---
  saveToFile: async () => {
    const state = get();
    const config = buildSceneEditorDraft(state);
    if (!config) return false;

    set({ isSaving: true, lastSaveError: null });

    try {
      await saveThroughStudioParent(state.worldId, state.sceneId, config);
      set({ isSaving: false, lastSaveTime: Date.now(), originalScene: config, lastSaveError: null });
      return true;
    } catch (err) {
      console.error("[SceneEditor] Save error:", err); // eslint-disable-line no-console
      set({ isSaving: false, lastSaveError: String(err) });
      return false;
    }
  },
}));

function buildMetaAction(form: PendingPointForm): SceneInteractionPoint["action"] {
  switch (form.actionType) {
    case "panel":
      return { type: "panel", panel: "shop" };
    case "scene-switch":
      return { type: "scene-switch", target: form.actionTarget || undefined };
  }
}

// Re-export for convenience
export { metaPointToComponent } from "./converters";
