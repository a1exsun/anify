import { useEffect } from "react";

import { useSceneEditorStore } from "./useSceneEditorStore";

/**
 * Keyboard handler for scene editor modes.
 * Registers/unregisters key listeners based on active editor mode.
 */
export function useSceneEditorKeyboard() {
  const {
    isOpen,
    activeMode,
    addBoundaryPoint,
    adjustCameraHeight,
    adjustGroundY,
    addInteractionPoint,
    boundaryClosed,
    editingPointId,
    moveEditingPointToCursor,
  } = useSceneEditorStore();

  useEffect(() => {
    if (!isOpen || activeMode === "none") return;

    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't intercept keys when typing in inputs
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

      switch (activeMode) {
        case "boundary":
          if (e.code === "KeyB" && !boundaryClosed) {
            e.preventDefault();
            addBoundaryPoint();
          }
          break;
        case "cameraHeight":
          if (e.code === "KeyZ") {
            e.preventDefault();
            adjustCameraHeight(-0.01);
          } else if (e.code === "KeyX") {
            e.preventDefault();
            adjustCameraHeight(0.01);
          }
          break;
        case "groundY":
          if (e.code === "KeyC") {
            e.preventDefault();
            adjustGroundY(-0.01);
          } else if (e.code === "KeyV") {
            e.preventDefault();
            adjustGroundY(0.01);
          }
          break;
        case "interactionPoints":
          if (e.code === "KeyM" && editingPointId) {
            e.preventDefault();
            moveEditingPointToCursor();
          } else if (e.code === "KeyN") {
            e.preventDefault();
            addInteractionPoint();
          }
          break;
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    isOpen,
    activeMode,
    boundaryClosed,
    addBoundaryPoint,
    adjustCameraHeight,
    adjustGroundY,
    addInteractionPoint,
    editingPointId,
    moveEditingPointToCursor,
  ]);
}
