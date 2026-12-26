import type { ErrorComponentProps } from "@tanstack/react-router";
import { useState } from "react";

import { useAppI18n } from "@/i18n/useAppI18n";

const buttonStyle = { border: "1px solid currentColor", borderRadius: ".25rem", fontWeight: "bold", minHeight: "44px", padding: ".1rem .75rem" };
const pagePadding = ["top", "right", "bottom", "left"].map((side) => `calc(.5rem + var(--mobile-safe-${side}))`).join(" ");

/** The error page of the router in the language of the interface. The page behind it is black in both themes. */
export function CrashPage({ error }: ErrorComponentProps) {
  const { t } = useAppI18n();
  const [show, setShow] = useState(import.meta.env.DEV);
  return (
    <div style={{ color: "#eef2ff", padding: pagePadding, maxWidth: "100%" }}>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: ".5rem" }}>
        <strong>{t("common.crash.title")}</strong>
        <button
          onClick={() => setShow((shown) => !shown)}
          style={buttonStyle}
          type="button"
        >
          {t(show ? "common.crash.hide" : "common.crash.show")}
        </button>
        <button onClick={() => window.location.reload()} style={buttonStyle} type="button">
          {t("common.crash.reload")}
        </button>
      </div>
      {show ? (
        <pre style={{ border: "1px solid red", borderRadius: ".25rem", color: "red", marginTop: ".25rem", overflow: "auto", padding: ".3rem" }}>
          {error.message}
        </pre>
      ) : null}
    </div>
  );
}
