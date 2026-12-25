import { useCallback, useEffect, useState } from "react";
import { useAppI18n } from "@/i18n/useAppI18n";

import { isMobileDevice } from "../../lib/deviceDetect";

const OVERLAY_STYLE: React.CSSProperties = {
  backdropFilter: "blur(12px)",
  background: "rgba(0, 0, 0, 0.65)",
  border: "1px solid rgba(255, 255, 255, 0.15)",
  borderRadius: 16,
  color: "#fff",
  maxWidth: 320,
  padding: "20px 24px",
  pointerEvents: "auto",
  position: "fixed",
  left: 20,
  top: 68,
  zIndex: 1001,
};

const KBD_STYLE: React.CSSProperties = {
  background: "rgba(255, 255, 255, 0.12)",
  border: "1px solid rgba(255, 255, 255, 0.2)",
  borderRadius: 5,
  display: "inline-block",
  fontWeight: 600,
  lineHeight: 1,
  minWidth: 24,
  padding: "4px 6px",
  textAlign: "center",
};

interface ControlRow {
  action: string;
  keys: string[];
}

export function DesktopControlsHelp() {
  const { t } = useAppI18n();
  const [isOpen, setIsOpen] = useState(false);
  const [isDesktop, setIsDesktop] = useState(false);

  useEffect(() => {
    setIsDesktop(!isMobileDevice());
  }, []);

  const handleEnter = useCallback(() => setIsOpen(true), []);
  const handleLeave = useCallback(() => setIsOpen(false), []);

  if (!isDesktop) return null;

  const controls: ControlRow[] = [
    { keys: ["W", "A", "S", "D"], action: t("desktopControls.move") },
    { keys: [t("desktopControls.mouseDrag")], action: t("desktopControls.look") },
    { keys: ["Space"], action: t("desktopControls.jump") },
    { keys: ["Shift"], action: t("desktopControls.run") },
    { keys: ["E"], action: t("desktopControls.interact") },
  ];

  return (
    <div
      onMouseEnter={handleEnter}
      onMouseLeave={handleLeave}
    >
      {/* Help button — top-left */}
      <button
        aria-label={t("desktopControls.title")}
        style={{
          alignItems: "center",
          backdropFilter: "blur(4px)",
          background: isOpen
            ? "rgba(255, 255, 255, 0.25)"
            : "rgba(255, 255, 255, 0.12)",
          border: "1.5px solid rgba(255, 255, 255, 0.25)",
          borderRadius: "50%",
          cursor: "pointer",
          display: "flex",
          height: 40,
          justifyContent: "center",
          pointerEvents: "auto",
          position: "fixed",
          left: 20,
          top: 20,
          transition: "background 0.2s",
          width: 40,
          zIndex: 1001,
        }}
        type="button"
      >
        <svg
          fill="none"
          height={20}
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          viewBox="0 0 24 24"
          width={20}
        >
          <circle cx="12" cy="12" r="10" />
          <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
          <line x1="12" x2="12.01" y1="17" y2="17" />
        </svg>
      </button>

      {/* Overlay panel */}
      {isOpen && (
        <div style={OVERLAY_STYLE}>
          <h3
            className="text-base font-bold"
            style={{
              letterSpacing: 0.5,
              margin: "0 0 14px",
            }}
          >
            {t("desktopControls.title")}
          </h3>

          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {controls.map((row) => (
              <div
                key={row.action}
                style={{
                  alignItems: "center",
                  display: "flex",
                  gap: 10,
                  justifyContent: "space-between",
                }}
              >
                <span className="text-base" style={{ opacity: 0.85 }}>
                  {row.action}
                </span>
                <span style={{ display: "flex", gap: 4 }}>
                  {row.keys.map((k) => (
                    <kbd key={k} className="text-base" style={KBD_STYLE}>
                      {k}
                    </kbd>
                  ))}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
