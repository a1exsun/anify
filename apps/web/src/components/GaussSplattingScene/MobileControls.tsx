import { motion } from "motion/react";
import { useCallback, useEffect, useSyncExternalStore } from "react";
import { useAppI18n } from "@/i18n/useAppI18n";

import {
  getInteractPressedSnapshot,
  getJumpPressedSnapshot,
  getRunningSnapshot,
  resetMoveInput,
  setInteractPressed,
  setJumpPressed,
  setMoveInput,
  setRunning,
  subscribeActionState,
  triggerInteract,
  triggerJump,
} from "./inputState";
import { VirtualJoystick } from "./VirtualJoystick";

interface MobileControlsProps {
  /** Joystick size in pixels */
  joystickSize?: number;
}

const RUN_ICON_URL = "/assets/icons/run.svg";
const JUMP_ICON_URL = "/assets/icons/jump.svg";
const TAP_ICON_URL = "/assets/icons/tap.svg";

const ACTION_BTN_SIZE = 52;
const ACTION_BTN_GAP = 14;
const ACTIVE_BUTTON_BACKGROUND = "rgba(251, 191, 36, 0.4)";
const ACTIVE_BUTTON_GLOW = "0 0 12px rgba(251, 191, 36, 0.5)";
const ACTIVE_ICON_FILTER = "brightness(1.2) sepia(1) saturate(3) hue-rotate(10deg)";

/** Shared styles for action buttons */
const baseBtnStyle: React.CSSProperties = {
  alignItems: "center",
  backdropFilter: "blur(4px)",
  border: "1.5px solid rgba(255, 255, 255, 0.25)",
  borderRadius: "50%",
  display: "flex",
  flexShrink: 0,
  height: ACTION_BTN_SIZE,
  justifyContent: "center",
  minHeight: ACTION_BTN_SIZE,
  minWidth: ACTION_BTN_SIZE,
  padding: 0,
  pointerEvents: "auto",
  touchAction: "none",
  width: ACTION_BTN_SIZE,
};

export function MobileControls({ joystickSize = 120 }: MobileControlsProps) {
  const { t } = useAppI18n();
  const isInteractPressed = useSyncExternalStore(
    subscribeActionState,
    getInteractPressedSnapshot,
    getInteractPressedSnapshot,
  );
  const isJumpPressed = useSyncExternalStore(
    subscribeActionState,
    getJumpPressedSnapshot,
    getJumpPressedSnapshot,
  );
  const isRunning = useSyncExternalStore(subscribeActionState, getRunningSnapshot, getRunningSnapshot);

  useEffect(() => {
    return () => {
      setInteractPressed(false);
      setJumpPressed(false);
      resetMoveInput();
      setRunning(false);
    };
  }, []);

  const handleRunStart = useCallback(() => {
    setRunning(true);
  }, []);

  const handleRunEnd = useCallback(() => {
    setRunning(false);
  }, []);

  const handleJump = useCallback(() => {
    setJumpPressed(true);
    triggerJump();
  }, []);

  const handleJumpEnd = useCallback(() => {
    setJumpPressed(false);
  }, []);

  const handleInteract = useCallback(() => {
    setInteractPressed(true);
    triggerInteract();
  }, []);

  const handleInteractEnd = useCallback(() => {
    setInteractPressed(false);
  }, []);
  // Triangle layout metrics for right-side buttons cluster
  const INTERACT_BTN_SIZE = 68;
  const CONTAINER_WIDTH = INTERACT_BTN_SIZE + ACTION_BTN_GAP + ACTION_BTN_SIZE; // 68 + 14 + 52 = 134
  const CONTAINER_HEIGHT = ACTION_BTN_SIZE * 2 + ACTION_BTN_GAP; // 52*2 + 14 = 118

  return (
    <>
      {/* Left joystick - Movement */}
      <VirtualJoystick
        onEnd={resetMoveInput}
        onMove={(x, y) => setMoveInput(x, y)}
        position="left"
        size={joystickSize}
      />

      {/* Right side - Action buttons (Triangle layout) */}
      <motion.div
        data-testid="mobile-action-cluster"
        data-ui-feedback="off"
        initial={{ opacity: 0, scale: 0.94, x: 24 }}
        animate={{ opacity: 1, scale: 1, x: 0 }}
        exit={{ opacity: 0, scale: 0.94, x: 20 }}
        transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
        style={{
          bottom: "var(--mobile-control-bottom)",
          height: CONTAINER_HEIGHT,
          pointerEvents: "none",
          position: "fixed",
          right: "var(--mobile-action-side)",
          width: CONTAINER_WIDTH,
          zIndex: 1000,
        }}
      >
        {/* Interact button – Left point of the triangle */}
        <button
          aria-label={t("mobileControls.interact")}
          onTouchStart={(e) => {
            e.stopPropagation();
            handleInteract();
          }}
          style={{
            ...baseBtnStyle,
            background: isInteractPressed ? ACTIVE_BUTTON_BACKGROUND : "rgba(255, 255, 255, 0.15)",
            boxShadow: isInteractPressed ? ACTIVE_BUTTON_GLOW : "none",
            height: INTERACT_BTN_SIZE,
            left: 0,
            minHeight: INTERACT_BTN_SIZE,
            minWidth: INTERACT_BTN_SIZE,
            position: "absolute",
            top: (CONTAINER_HEIGHT - INTERACT_BTN_SIZE) / 2, // Centered vertically
            width: INTERACT_BTN_SIZE,
          }}
          onTouchCancel={handleInteractEnd}
          onTouchEnd={handleInteractEnd}
          type="button"
        >
          <img
            alt={t("mobileControls.interact")}
            src={TAP_ICON_URL}
            style={{
              filter: isInteractPressed ? ACTIVE_ICON_FILTER : "none",
              flexShrink: 0,
              height: 36, // Increased from 28
              objectFit: "contain",
              width: 36, // Increased from 28
            }}
          />
        </button>

        {/* Jump button – Top-Right point of the triangle */}
        <button
          aria-label={t("mobileControls.jump")}
          onTouchStart={(e) => {
            e.stopPropagation();
            handleJump();
          }}
          style={{
            ...baseBtnStyle,
            background: isJumpPressed ? ACTIVE_BUTTON_BACKGROUND : "rgba(255, 255, 255, 0.15)",
            boxShadow: isJumpPressed ? ACTIVE_BUTTON_GLOW : "none",
            right: 0,
            position: "absolute",
            top: 0,
          }}
          onTouchCancel={handleJumpEnd}
          onTouchEnd={handleJumpEnd}
          type="button"
        >
          <img
            alt={t("mobileControls.jump")}
            src={JUMP_ICON_URL}
            style={{
              filter: isJumpPressed ? ACTIVE_ICON_FILTER : "none",
              flexShrink: 0,
              height: 36,
              objectFit: "contain",
              width: 36,
            }}
          />
        </button>

        {/* Run button – Bottom-Right point of the triangle (hold to sprint) */}
        <button
          aria-label={t("mobileControls.run")}
          onTouchEnd={(e) => {
            e.stopPropagation();
            handleRunEnd();
          }}
          onTouchCancel={(e) => {
            e.stopPropagation();
            handleRunEnd();
          }}
          onTouchStart={(e) => {
            e.stopPropagation();
            handleRunStart();
          }}
          style={{
            ...baseBtnStyle,
            background: isRunning ? ACTIVE_BUTTON_BACKGROUND : "rgba(255, 255, 255, 0.15)",
            boxShadow: isRunning ? ACTIVE_BUTTON_GLOW : "none",
            right: 0,
            position: "absolute",
            bottom: 0,
          }}
          type="button"
        >
          <img
            alt={t("mobileControls.run")}
            src={RUN_ICON_URL}
            style={{
              filter: isRunning ? ACTIVE_ICON_FILTER : "none",
              flexShrink: 0,
              height: 26,
              objectFit: "contain",
              width: 26,
            }}
          />
        </button>
      </motion.div>
    </>
  );
}
