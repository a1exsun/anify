import type { CSSProperties } from "react";
import { useMemo } from "react";
import { useLocation } from "@tanstack/react-router";

import { WorldPicture } from "@/components/ui/WorldPicture";
import { useWorld } from "@/contexts/WorldContext";
import { displayMediaUrl } from "@/lib/adventure-media-display";

const DEFAULT_BACKGROUND = "/background.webp";

interface AdventureBackgroundProps {
  /** When set, overrides the world/area background with this URL (image URL or video URL). */
  overrideUrl?: string | null;
  overrideKind?: "image" | "video" | null;
}

export function AdventureBackground({
  overrideUrl = null,
  overrideKind = null,
}: AdventureBackgroundProps) {
  // Use useLocation to get search params without throwing
  const location = useLocation();
  const searchParams = new URLSearchParams(location.search);
  const areaIdFromSearch = searchParams.get("area") ?? undefined;

  const { currentWorld, isLoading } = useWorld();

  // useMemo must be called before any early returns to maintain consistent hook order
  const resolvedImageUrl = useMemo(() => {
    if (overrideUrl) return displayMediaUrl(overrideUrl);
    if (!currentWorld || !areaIdFromSearch) return DEFAULT_BACKGROUND;
    return currentWorld.areas.find((area) => area.id === areaIdFromSearch)?.backgroundUrl || DEFAULT_BACKGROUND;
  }, [currentWorld, areaIdFromSearch, overrideUrl]);

  const containerBaseStyle: CSSProperties = {
    height: "calc(var(--ios-lvh, 100dvh) + var(--ios-blur-offset, 0px))",
    left: 0,
    pointerEvents: "none",
    position: "absolute",
    top: 0,
    width: "100%",
    zIndex: 0,
    overflow: "hidden",
  };

  // Don't render until world data is loaded (unless we have an override)
  if (!overrideUrl && (!currentWorld || isLoading)) {
    return null;
  }

  if (overrideUrl && overrideKind === "video") {
    return (
      <div aria-hidden="true" style={containerBaseStyle}>
        <video
          src={resolvedImageUrl}
          autoPlay
          loop
          muted
          playsInline
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
          }}
        />
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      style={{ ...containerBaseStyle, backgroundColor: "#000" }}
    >
      <WorldPicture
        alt=""
        className="h-full w-full object-cover"
        src={resolvedImageUrl}
        fallback={<img alt="" className="h-full w-full object-cover" src={DEFAULT_BACKGROUND} />}
      />
    </div>
  );
}
