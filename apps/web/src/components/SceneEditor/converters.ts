import type { InteractionAction, InteractionPoint, WallConfig } from "@/components/GaussSplattingScene/types";
import type { SceneInteractionPoint, WallSegment } from "@/types/world-metadata";

/**
 * Convert component WallConfig → metadata WallSegment[].
 * Used when saving boundary editor output to scene JSON.
 */
export function wallConfigToSegments(config: WallConfig): WallSegment[] {
  return config.walls.map((w) => ({
    start: { x: w.start[0], y: 0, z: w.start[1] },
    end: { x: w.end[0], y: 0, z: w.end[1] },
    height: w.height ?? config.defaultHeight,
  }));
}

/**
 * Convert metadata SceneInteractionPoint → component InteractionPoint.
 * This mirrors what buildInteractionPoints() does in explore.tsx.
 */
export function metaPointToComponent(p: SceneInteractionPoint): InteractionPoint {
  return {
    id: p.id,
    label: p.name,
    position: [p.position.x, p.position.y, p.position.z],
    triggerDistance: p.radius,
    displayType: "icon",
    svgIcon: p.svgIcon,
    action: metaActionToComponent(p.action),
  };
}

/**
 * Convert metadata action → component InteractionAction.
 * This mirrors what mapAction() does in explore.tsx.
 */
function metaActionToComponent(
  action: SceneInteractionPoint["action"],
): InteractionAction {
  switch (action.type) {
    case "scene-switch":
      return {
        type: "scene-switch",
        scene: { splatUrl: "", wallsConfigUrl: "", interactionPointsUrl: "", floorConfigUrl: "" },
      };
    case "panel":
      return {
        type: "panel",
        panel: "shop",
      };
  }
}
