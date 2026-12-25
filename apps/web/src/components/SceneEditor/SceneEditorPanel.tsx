import { useCallback } from "react";
import { useAppI18n } from "@/i18n/useAppI18n";

import { useSceneEditorStore } from "./useSceneEditorStore";

const inputClass =
  "w-full bg-white/10 border border-white/30 rounded px-2 py-1 text-base text-white placeholder-white/40 outline-none focus:border-white/60";
const selectClass =
  "bg-white/10 border border-white/30 rounded px-2 py-1 text-base text-white outline-none";

function EditorButton({
  children,
  color = "blue",
  disabled = false,
  onClick,
  small = false,
}: {
  children: React.ReactNode;
  color?: "blue" | "green" | "red" | "amber" | "gray" | "cyan" | "purple";
  disabled?: boolean;
  onClick: () => void;
  small?: boolean;
}) {
  const colorMap = {
    blue: "bg-blue-500 hover:bg-blue-600",
    green: "bg-green-500 hover:bg-green-600",
    red: "bg-red-500 hover:bg-red-600",
    amber: "bg-amber-500 hover:bg-amber-600",
    gray: "bg-gray-500 hover:bg-gray-600",
    cyan: "bg-cyan-500 hover:bg-cyan-600",
    purple: "bg-purple-500 hover:bg-purple-600",
  };

  return (
    <button
      data-ui-feedback="subtle"
      className={`${disabled ? "bg-gray-600 cursor-not-allowed" : `${colorMap[color]} cursor-pointer`} text-white border-none rounded text-base ${small ? "px-2 py-1" : "px-3 py-1.5"}`}
      disabled={disabled}
      onClick={onClick}
      type="button"
    >
      {children}
    </button>
  );
}

function Section({ children }: { children: React.ReactNode }) {
  return (
    <div className="border-t border-white/20 pt-2.5 mt-2.5">{children}</div>
  );
}

function DebugWallsSection() {
  const { t } = useAppI18n();
  const { showDebugWalls, toggleDebugWalls } = useSceneEditorStore();

  return (
    <label className="flex items-center gap-1.5 cursor-pointer select-none text-base">
      <input
        checked={showDebugWalls}
        className="accent-blue-500"
        onChange={toggleDebugWalls}
        type="checkbox"
      />
      {t("sceneEditor.showDebugWalls")}
    </label>
  );
}

function BoundarySection() {
  const { t } = useAppI18n();
  const {
    activeMode,
    boundaryPoints,
    boundaryClosed,
    startBoundaryEdit,
    undoBoundaryPoint,
    completeBoundary,
    applyBoundary,
    cancelBoundary,
  } = useSceneEditorStore();

  const otherModeActive = activeMode !== "none" && activeMode !== "boundary";

  if (activeMode !== "boundary") {
    return (
      <EditorButton
        color="blue"
        disabled={otherModeActive}
        onClick={startBoundaryEdit}
      >
        {t("sceneEditor.boundary.configure")}
      </EditorButton>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="text-green-400 text-base">
        {t("sceneEditor.boundary.markedPointsHint", { count: boundaryPoints.length })}
      </div>
      <div className="flex gap-1.5 justify-center">
        {!boundaryClosed ? (
          <>
            <EditorButton
              color="amber"
              disabled={boundaryPoints.length === 0}
              onClick={undoBoundaryPoint}
              small
            >
              {t("sceneEditor.common.undo")}
            </EditorButton>
            <EditorButton
              color="green"
              disabled={boundaryPoints.length < 3}
              onClick={() => completeBoundary()}
              small
            >
              {t("sceneEditor.common.done")}
            </EditorButton>
            <EditorButton color="red" onClick={cancelBoundary} small>
              {t("sceneEditor.common.cancel")}
            </EditorButton>
          </>
        ) : (
          <>
            <EditorButton color="green" onClick={applyBoundary} small>
              {t("sceneEditor.boundary.apply")}
            </EditorButton>
            <EditorButton color="red" onClick={cancelBoundary} small>
              {t("sceneEditor.common.cancel")}
            </EditorButton>
          </>
        )}
      </div>
    </div>
  );
}

function CameraHeightSection() {
  const { t } = useAppI18n();
  const {
    activeMode,
    draftCameraHeight,
    applyCameraHeight,
    cancelCameraHeight,
  } = useSceneEditorStore();

  const otherModeActive = activeMode !== "none" && activeMode !== "cameraHeight";

  if (activeMode !== "cameraHeight") {
    return (
      <EditorButton
        color="cyan"
        disabled={otherModeActive}
        onClick={() => useSceneEditorStore.getState().setMode("cameraHeight")}
      >
        {t("sceneEditor.cameraHeight.configure")}
      </EditorButton>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="text-cyan-300 text-base">
        {t("sceneEditor.cameraHeight.currentHeightHint", {
          height: draftCameraHeight.toFixed(2),
        })}
      </div>
      <div className="flex gap-1.5 justify-center">
        <EditorButton color="green" onClick={applyCameraHeight} small>
          {t("sceneEditor.common.done")}
        </EditorButton>
        <EditorButton color="red" onClick={cancelCameraHeight} small>
          {t("sceneEditor.common.cancel")}
        </EditorButton>
      </div>
    </div>
  );
}

function InitialCameraSection() {
  const { t } = useAppI18n();
  const {
    activeMode,
    draftStartPosition,
    draftSpawnRotation,
    draftSpawnPitch,
    startInitialCameraEdit,
    captureCurrentCamera,
    applyInitialCamera,
    cancelInitialCamera,
  } = useSceneEditorStore();

  const otherModeActive = activeMode !== "none" && activeMode !== "initialCamera";

  if (activeMode !== "initialCamera") {
    return (
      <EditorButton
        color="green"
        disabled={otherModeActive}
        onClick={startInitialCameraEdit}
      >
        {t("sceneEditor.initialCamera.configure")}
      </EditorButton>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="text-green-300 text-base leading-5">
        {t("sceneEditor.initialCamera.position", {
          x: draftStartPosition[0].toFixed(3),
          y: draftStartPosition[1].toFixed(3),
          z: draftStartPosition[2].toFixed(3),
        })}
        <br />
        {t("sceneEditor.initialCamera.rotation", {
          yaw: draftSpawnRotation.toFixed(2),
          pitch: draftSpawnPitch.toFixed(2),
        })}
      </div>
      <div className="text-white/60 text-base">
        {t("sceneEditor.initialCamera.captureHint")}
      </div>
      <div className="flex gap-1.5 justify-center flex-wrap">
        <EditorButton color="blue" onClick={captureCurrentCamera} small>
          {t("sceneEditor.initialCamera.capture")}
        </EditorButton>
        <EditorButton color="green" onClick={applyInitialCamera} small>
          {t("sceneEditor.common.done")}
        </EditorButton>
        <EditorButton color="red" onClick={cancelInitialCamera} small>
          {t("sceneEditor.common.cancel")}
        </EditorButton>
      </div>
    </div>
  );
}

function GroundYSection() {
  const { t } = useAppI18n();
  const {
    activeMode,
    draftGroundY,
    applyGroundY,
    cancelGroundY,
  } = useSceneEditorStore();

  const otherModeActive = activeMode !== "none" && activeMode !== "groundY";

  if (activeMode !== "groundY") {
    return (
      <EditorButton
        color="amber"
        disabled={otherModeActive}
        onClick={() => useSceneEditorStore.getState().setMode("groundY")}
      >
        {t("sceneEditor.groundY.configure")}
      </EditorButton>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="text-amber-300 text-base">
        {t("sceneEditor.groundY.currentHeightHint", {
          height: draftGroundY.toFixed(2),
        })}
      </div>
      <div className="flex gap-1.5 justify-center">
        <EditorButton color="green" onClick={applyGroundY} small>
          {t("sceneEditor.common.done")}
        </EditorButton>
        <EditorButton color="red" onClick={cancelGroundY} small>
          {t("sceneEditor.common.cancel")}
        </EditorButton>
      </div>
    </div>
  );
}

function InteractionPointsSection() {
  const { t } = useAppI18n();
  const {
    activeMode,
    draftInteractionPoints,
    editingPointId,
    pendingForm,
    selectPoint,
    startInteractionEdit,
    updatePendingForm,
    updateEditingPoint,
    deleteEditingPoint,
    cancelEditingPoint,
    undoLastPoint,
    applyInteractionPoints,
    cancelInteractionPoints,
    sceneTargets,
  } = useSceneEditorStore();
  const editingPoint = editingPointId
    ? draftInteractionPoints.find((point) => point.id === editingPointId) ?? null
    : null;
  const editingPointPosition = pendingForm.position
    ?? (editingPoint
      ? [editingPoint.position.x, editingPoint.position.y, editingPoint.position.z] as [number, number, number]
      : null);
  const adventureSceneIds = sceneTargets.adventure;

  const otherModeActive = activeMode !== "none" && activeMode !== "interactionPoints";

  if (activeMode !== "interactionPoints") {
    return (
      <EditorButton
        color="purple"
        disabled={otherModeActive}
        onClick={startInteractionEdit}
      >
        {t("sceneEditor.interaction.configure")}
      </EditorButton>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <div className={`text-base ${editingPointId ? "text-amber-400" : "text-purple-300"}`}>
        {editingPointId
          ? t("sceneEditor.interaction.editingHint")
          : t("sceneEditor.interaction.markedPointsHint", {
            count: draftInteractionPoints.length,
          })}
      </div>

      {/* 点位列表：点击名称即可选中该点编辑，无需在 3D 中点选 */}
      {draftInteractionPoints.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {draftInteractionPoints.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`rounded px-2 py-0.5 text-base border cursor-pointer ${
                editingPointId === p.id
                  ? "border-amber-400 bg-amber-500/25 text-amber-200"
                  : "border-white/30 bg-white/10 text-white/80 hover:bg-white/20"
              }`}
              onClick={() => selectPoint(p.id)}
            >
              {p.name || p.id}
            </button>
          ))}
        </div>
      )}

      {/* Point form fields */}
      <div className="flex flex-col gap-1.5">
        {/* Name + Radius */}
        <div className="flex gap-1.5">
          <input
            className={inputClass}
            onChange={(e) => updatePendingForm({ name: e.target.value })}
            placeholder={t("sceneEditor.interaction.form.namePlaceholder")}
            type="text"
            value={pendingForm.name}
          />
          <input
            className={`${inputClass} w-14 text-center`}
            onChange={(e) => updatePendingForm({ radius: e.target.value })}
            placeholder={t("sceneEditor.interaction.form.radiusPlaceholder")}
            type="text"
            value={pendingForm.radius}
          />
        </div>

        {/* Position (edit mode only) */}
        {editingPointId && editingPointPosition && (
          <div className="rounded border border-white/15 bg-white/5 px-2 py-1.5">
            <div className="text-white/60 text-base">
              {t("sceneEditor.interaction.form.positionLabel")}
            </div>
            <div className="text-base text-white mt-0.5">
              X {editingPointPosition[0].toFixed(3)} | Y {editingPointPosition[1].toFixed(3)} | Z {editingPointPosition[2].toFixed(3)}
            </div>
            <div className="text-base text-amber-300 mt-1">
              {t("sceneEditor.interaction.form.positionHint")}
            </div>
          </div>
        )}

        {/* Interaction icon */}
        <div className="flex gap-1.5 items-center">
          <span className="text-white/60 text-base shrink-0">
            {t("sceneEditor.interaction.form.displayLabel")}
          </span>
          <select
            className={selectClass}
            onChange={(e) => updatePendingForm({ svgIcon: e.target.value })}
            value={pendingForm.svgIcon}
          >
            <option value="door">{t("sceneEditor.interaction.form.iconType.door")}</option>
            <option value="map">{t("sceneEditor.interaction.form.iconType.map")}</option>
            <option value="treasure">{t("sceneEditor.interaction.form.iconType.treasure")}</option>
            <option value="adventure">{t("sceneEditor.interaction.form.iconType.adventure")}</option>
          </select>
        </div>

        {/* Action type */}
        <div className="flex gap-1.5 items-center">
          <span className="text-white/60 text-base shrink-0">
            {t("sceneEditor.interaction.form.actionLabel")}
          </span>
          <select
            className={selectClass}
            onChange={(e) =>
              updatePendingForm({
                actionType: e.target.value as typeof pendingForm.actionType,
              })
            }
            value={pendingForm.actionType}
          >
            <option value="panel">{t("sceneEditor.interaction.form.actionType.panel")}</option>
            <option value="scene-switch">{t("sceneEditor.interaction.form.actionType.sceneSwitch")}</option>
          </select>
        </div>

        {pendingForm.actionType === "scene-switch" && (
          <div className="flex flex-col gap-0.5">
            <input
              className={inputClass}
              list="scene-id-list"
              onChange={(e) => updatePendingForm({ actionTarget: e.target.value })}
              placeholder={t("sceneEditor.interaction.form.actionTargetPlaceholder.sceneSwitchAdventure")}
              type="text"
              value={pendingForm.actionTarget}
            />
            <datalist id="scene-id-list">
              {adventureSceneIds.map((id) => (
                <option key={id} value={id} />
              ))}
            </datalist>
          </div>
        )}

        {pendingForm.actionType === "panel" && (
          <p className="text-base text-white/60">{t("sceneEditor.interaction.form.panelType.shop")}</p>
        )}

      </div>

      {/* Action buttons */}
      <div className="flex gap-1.5 justify-center flex-wrap">
        {editingPointId ? (
          <>
            <EditorButton color="green" onClick={updateEditingPoint} small>
              {t("sceneEditor.common.update")}
            </EditorButton>
            <EditorButton color="red" onClick={deleteEditingPoint} small>
              {t("sceneEditor.common.delete")}
            </EditorButton>
            <EditorButton color="gray" onClick={cancelEditingPoint} small>
              {t("sceneEditor.interaction.cancelEditing")}
            </EditorButton>
          </>
        ) : (
          <>
            <EditorButton
              color="amber"
              disabled={draftInteractionPoints.length === 0}
              onClick={undoLastPoint}
              small
            >
              {t("sceneEditor.common.undo")}
            </EditorButton>
            <EditorButton color="green" onClick={applyInteractionPoints} small>
              {t("sceneEditor.common.done")}
            </EditorButton>
            <EditorButton color="red" onClick={cancelInteractionPoints} small>
              {t("sceneEditor.common.cancel")}
            </EditorButton>
          </>
        )}
      </div>
    </div>
  );
}

function SaveSection() {
  const { t } = useAppI18n();
  const { isSaving, lastSaveError, lastSaveTime, saveToFile } =
    useSceneEditorStore();

  const handleSave = useCallback(async () => {
    await saveToFile();
  }, [saveToFile]);

  return (
    <div className="flex flex-col gap-1.5 items-center">
      <EditorButton
        color="green"
        disabled={isSaving}
        onClick={() => void handleSave()}
      >
        {isSaving ? t("sceneEditor.save.saving") : t("sceneEditor.save.saveToFile")}
      </EditorButton>
      {lastSaveError && (
        <div className="text-red-400 text-base">{lastSaveError}</div>
      )}
      {lastSaveTime && !lastSaveError && (
        <div className="text-green-400 text-base">
          {t("sceneEditor.save.savedAndRefreshed", {
            time: new Date(lastSaveTime).toLocaleTimeString(),
          })}
        </div>
      )}
    </div>
  );
}

export function SceneEditorPanel() {
  const { t } = useAppI18n();
  const { isOpen, close, worldId, sceneId } = useSceneEditorStore();

  if (!isOpen) return null;

  return (
    <div
      className="fixed top-4 right-4 z-[10000] w-72 max-h-[90vh] overflow-y-auto bg-black/80 backdrop-blur-md rounded-lg text-white text-base p-3.5 shadow-2xl"
      style={{ scrollbarWidth: "thin", pointerEvents: "auto" }}
    >
      <div className="flex items-center justify-between mb-2">
        <div className="font-bold text-base">
          {t("sceneEditor.title")}
          <span className="text-white/50 font-normal ml-1.5">
            {worldId}/{sceneId}
          </span>
        </div>
        <button
          className="bg-white/10 hover:bg-white/20 text-white border-none rounded w-5 h-5 flex items-center justify-center cursor-pointer text-base"
          onClick={close}
          type="button"
        >
          X
        </button>
      </div>

      <DebugWallsSection />

      <Section>
        <BoundarySection />
      </Section>

      <Section>
        <InitialCameraSection />
      </Section>

      <Section>
        <CameraHeightSection />
      </Section>

      <Section>
        <GroundYSection />
      </Section>

      <Section>
        <InteractionPointsSection />
      </Section>

      <Section>
        <SaveSection />
      </Section>
    </div>
  );
}
