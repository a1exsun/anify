import type { CSSProperties } from "react";
import { useMemo } from "react";
import { useLocation } from "@tanstack/react-router";

import { useWorld } from "@/contexts/WorldContext";
import { displayMediaUrl } from "@/lib/adventure-media-display";

interface AdventureBackgroundProps {
  imageUrl?: string;
  style?: CSSProperties;
  /** When set, overrides the world/area background with this URL (image URL or video URL). */
  overrideUrl?: string | null;
  overrideKind?: "image" | "video" | null;
}

export function AdventureBackground({
  imageUrl = "/background.jpg",
  style = {},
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
    if (!currentWorld || !areaIdFromSearch) return imageUrl;
    return currentWorld.areas.find((area) => area.id === areaIdFromSearch)?.backgroundUrl ?? imageUrl;
  }, [currentWorld, areaIdFromSearch, imageUrl, overrideUrl]);

  const containerBaseStyle: CSSProperties = {
    height: "calc(var(--ios-lvh, 100dvh) + var(--ios-blur-offset, 0px))",
    left: 0,
    pointerEvents: "none",
    position: "absolute",
    top: 0,
    width: "100%",
    zIndex: 0,
    overflow: "hidden",
    ...style,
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
      style={{
        ...containerBaseStyle,
        backgroundColor: "#000",
        backgroundImage: `url("${resolvedImageUrl}")`,
        backgroundPosition: "center",
        backgroundRepeat: "no-repeat",
        backgroundSize: "cover",
      }}
    />
  );
}
