import {
  forwardRef,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

/* ---------- Main LiquidGlass component ---------- */
export interface LiquidGlassProps {
  children: ReactNode;
  cornerRadius?: number | string;
  className?: string;
  padding?: string;
  onClick?: () => void;
  /** The name of a button that shows only an icon. With it the element is a real button. */
  label?: string;
  /**
   * Background color for the glass effect.
   * Default: original light glass in light mode, black glass in dark mode.
   */
  backgroundColor?: string;
  /**
   * Backdrop blur amount in pixels.
   * Default: 6
   */
  blurAmount?: number;
  /**
   * HTML id attribute for the element.
   */
  id?: string;
  /**
   * When true, inner content expands to fill the container width.
   * Default: false
   */
  fullWidth?: boolean;
  /**
   * Controls how inner content is laid out when fullWidth is enabled.
   * "center" keeps legacy centered content behavior, "stretch" lets children manage their own width/layout.
   * Default: "center"
   */
  fullWidthContentLayout?: "center" | "stretch";
}

export const LiquidGlass = forwardRef<HTMLDivElement, LiquidGlassProps>(
  (
    {
      children,
      cornerRadius = 999,
      className = "",
      padding = "12px",
      onClick,
      label,
      backgroundColor,
      blurAmount = 6,
      id,
      fullWidth = false,
      fullWidthContentLayout = "center",
    },
    ref
  ) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const [isHovered, setIsHovered] = useState(false);
    const [isActive, setIsActive] = useState(false);
    const isTouchDevice = useRef(false);
    const [mouseOffset, setMouseOffset] = useState({ x: 0, y: 0 });
    const [isDarkTheme, setIsDarkTheme] = useState(() =>
      typeof document !== "undefined" ? document.documentElement.classList.contains("dark") : false,
    );

    useEffect(() => {
      const root = document.documentElement;
      const syncTheme = () => setIsDarkTheme(root.classList.contains("dark"));
      const observer = new MutationObserver(syncTheme);

      syncTheme();
      observer.observe(root, {
        attributes: true,
        attributeFilter: ["class", "data-theme"],
      });

      return () => observer.disconnect();
    }, []);

    // Internal mouse tracking
    const handleMouseMove = useCallback((e: MouseEvent) => {
      const container = containerRef.current;
      if (!container) return;

      const rect = container.getBoundingClientRect();
      const centerX = rect.left + rect.width / 2;
      const centerY = rect.top + rect.height / 2;

      setMouseOffset({
        x: ((e.clientX - centerX) / rect.width) * 100,
        y: ((e.clientY - centerY) / rect.height) * 100,
      });
    }, []);

    // Set up mouse tracking
    useEffect(() => {
      const container = containerRef.current;
      if (!container) return;

      container.addEventListener("mousemove", handleMouseMove);
      return () => container.removeEventListener("mousemove", handleMouseMove);
    }, [handleMouseMove]);

    const borderGradient = isDarkTheme
      ? `linear-gradient(
          ${135 + mouseOffset.x * 1.2}deg,
          rgba(255, 255, 255, 0.0) 0%,
          rgba(255, 255, 255, ${0.08 + Math.abs(mouseOffset.x) * 0.006}) ${Math.max(10, 33 + mouseOffset.y * 0.3)}%,
          rgba(255, 255, 255, ${0.28 + Math.abs(mouseOffset.x) * 0.008}) ${Math.min(90, 66 + mouseOffset.y * 0.4)}%,
          rgba(255, 255, 255, 0.0) 100%
        )`
      : `linear-gradient(
          ${135 + mouseOffset.x * 1.2}deg,
          rgba(255, 255, 255, 0.0) 0%,
          rgba(255, 255, 255, ${0.12 + Math.abs(mouseOffset.x) * 0.008}) ${Math.max(10, 33 + mouseOffset.y * 0.3)}%,
          rgba(255, 255, 255, ${0.4 + Math.abs(mouseOffset.x) * 0.012}) ${Math.min(90, 66 + mouseOffset.y * 0.4)}%,
          rgba(255, 255, 255, 0.0) 100%
        )`;

    const borderGradient2 = isDarkTheme
      ? `linear-gradient(
          ${135 + mouseOffset.x * 1.2}deg,
          rgba(255, 255, 255, 0.0) 0%,
          rgba(255, 255, 255, ${0.18 + Math.abs(mouseOffset.x) * 0.006}) ${Math.max(10, 33 + mouseOffset.y * 0.3)}%,
          rgba(255, 255, 255, ${0.38 + Math.abs(mouseOffset.x) * 0.01}) ${Math.min(90, 66 + mouseOffset.y * 0.4)}%,
          rgba(255, 255, 255, 0.0) 100%
        )`
      : `linear-gradient(
          ${135 + mouseOffset.x * 1.2}deg,
          rgba(255, 255, 255, 0.0) 0%,
          rgba(255, 255, 255, ${0.32 + Math.abs(mouseOffset.x) * 0.008}) ${Math.max(10, 33 + mouseOffset.y * 0.3)}%,
          rgba(255, 255, 255, ${0.6 + Math.abs(mouseOffset.x) * 0.012}) ${Math.min(90, 66 + mouseOffset.y * 0.4)}%,
          rgba(255, 255, 255, 0.0) 100%
        )`;
    const resolvedBorderRadius = typeof cornerRadius === "number" ? `${cornerRadius}px` : cornerRadius;
    const resolvedBackgroundColor = backgroundColor ?? (isDarkTheme ? "rgba(8, 10, 14, 0.42)" : "rgba(60, 60, 60, 0.20)");
    const borderShadow = isDarkTheme
      ? "0 0 0 0.5px rgba(255, 255, 255, 0.2) inset, 0 1px 3px rgba(255, 255, 255, 0.12) inset, 0 1px 4px rgba(0, 0, 0, 0.42)"
      : "0 0 0 0.5px rgba(255, 255, 255, 0.5) inset, 0 1px 3px rgba(255, 255, 255, 0.25) inset, 0 1px 4px rgba(0, 0, 0, 0.35)";
    const hoverOverlay = isDarkTheme
      ? "radial-gradient(circle at 50% 0%, rgba(255, 255, 255, 0.28) 0%, rgba(255, 255, 255, 0) 55%)"
      : "radial-gradient(circle at 50% 0%, rgba(255, 255, 255, 0.5) 0%, rgba(255, 255, 255, 0) 50%)";
    const activeOverlay = isDarkTheme
      ? "radial-gradient(circle at 50% 0%, rgba(255, 255, 255, 0.55) 0%, rgba(255, 255, 255, 0) 80%)"
      : "radial-gradient(circle at 50% 0%, rgba(255, 255, 255, 1) 0%, rgba(255, 255, 255, 0) 80%)";
    const shouldCenterFullWidthContent = fullWidth && fullWidthContentLayout === "center";

    const Root = (label ? "button" : "div") as "div";

    return (
      <Root
        {...(label && { "aria-label": label, type: "button" })}
        id={id}
        data-ui-surface
        data-ui-feedback={onClick ? "glass" : undefined}
        ref={(node) => {
          (containerRef as React.MutableRefObject<HTMLDivElement | null>).current = node;
          if (typeof ref === "function") {
            ref(node);
          } else if (ref) {
            ref.current = node;
          }
        }}
        className={`${className} ${Boolean(onClick) ? "cursor-pointer" : ""}`}
        style={{
          position: "relative",
          display: fullWidth ? "block" : "inline-block",
          width: fullWidth ? "100%" : undefined,
          borderRadius: resolvedBorderRadius,
          // IMPORTANT: backdrop-filter must be on the container itself, not on a child element.
          // When backdrop-filter is on an absolutely-positioned child span, Chrome fails to
          // blur WebGL canvas content (e.g., the battle scene). Safari works either way.
          // Keeping it on the container (like Dock component) ensures cross-browser compatibility.
          backgroundColor: resolvedBackgroundColor,
          ...(blurAmount > 0 && {
            backdropFilter: `blur(${blurAmount}px)`,
            WebkitBackdropFilter: `blur(${blurAmount}px)`,
          }),
        }}
        onClick={onClick}
        onMouseEnter={() => {
          // Only apply hover on non-touch devices
          if (!isTouchDevice.current) {
            setIsHovered(true);
          }
        }}
        onMouseLeave={() => {
          setIsHovered(false);
          setIsActive(false);
        }}
        onMouseDown={() => {
          if (!isTouchDevice.current) {
            setIsActive(true);
          }
        }}
        onMouseUp={() => setIsActive(false)}
        onTouchStart={() => {
          isTouchDevice.current = true;
          setIsActive(true);
        }}
        onTouchEnd={() => {
          setIsActive(false);
          setIsHovered(false);
        }}
        onTouchCancel={() => {
          setIsActive(false);
          setIsHovered(false);
        }}
      >
        {/* Border layer 1 - stable position, only gradient changes with mouse */}
        <span
          style={{
            position: "absolute",
            inset: 0,
            borderRadius: resolvedBorderRadius,
            pointerEvents: "none",
            mixBlendMode: "screen",
            opacity: 0.2,
            padding: "1.5px",
            WebkitMask: "linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)",
            WebkitMaskComposite: "xor",
            maskComposite: "exclude",
            boxShadow: borderShadow,
            background: borderGradient,
            transition: "background 0.15s ease-out",
          }}
        />

        {/* Border layer 2 - stable position, only gradient changes with mouse */}
        <span
          style={{
            position: "absolute",
            inset: 0,
            borderRadius: resolvedBorderRadius,
            pointerEvents: "none",
            mixBlendMode: "overlay",
            padding: "1.5px",
            WebkitMask: "linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)",
            WebkitMaskComposite: "xor",
            maskComposite: "exclude",
            boxShadow: borderShadow,
            background: borderGradient2,
            transition: "background 0.15s ease-out",
          }}
        />

        {/* Hover effects - stable position */}
        {Boolean(onClick) && (
          <>
            <div
              style={{
                position: "absolute",
                inset: 0,
                borderRadius: resolvedBorderRadius,
                pointerEvents: "none",
                transition: "all 0.2s ease-out",
                opacity: isHovered || isActive ? 0.5 : 0,
                backgroundImage: hoverOverlay,
                mixBlendMode: "overlay",
              }}
            />
            <div
              style={{
                position: "absolute",
                inset: 0,
                borderRadius: resolvedBorderRadius,
                pointerEvents: "none",
                transition: "all 0.2s ease-out",
                opacity: isActive ? 0.5 : 0,
                backgroundImage: activeOverlay,
                mixBlendMode: "overlay",
              }}
            />
            <div
              style={{
                position: "absolute",
                inset: 0,
                borderRadius: resolvedBorderRadius,
                pointerEvents: "none",
                transition: "all 0.2s ease-out",
                opacity: isHovered ? 0.4 : isActive ? 0.8 : 0,
                backgroundImage: activeOverlay,
                mixBlendMode: "overlay",
              }}
            />
          </>
        )}

        {/* Glass body - contains user content, NOT affected by transform */}
        <div
          className="glass"
          style={{
            borderRadius: resolvedBorderRadius,
            position: "relative",
            display: fullWidth ? (shouldCenterFullWidthContent ? "flex" : "block") : "inline-flex",
            alignItems: shouldCenterFullWidthContent ? "center" : undefined,
            justifyContent: shouldCenterFullWidthContent ? "center" : undefined,
            gap: "12px",
            padding,
            overflow: "hidden",
            transition: "all 0.2s ease-in-out",
            width: fullWidth ? "100%" : undefined,
          }}
        >
          {/* User content */}
          <div
            style={{
              position: "relative",
              zIndex: 1,
              fontFamily: "system-ui",
              fontWeight: 500,
              lineHeight: 1,
              color: isDarkTheme ? "#f8fbff" : "white",
              textShadow: isDarkTheme ? "0px 2px 12px rgba(0, 0, 0, 0.45)" : "0px 2px 12px rgba(0, 0, 0, 0.4)",
              transition: "all 0.15s ease-in-out",
              width: fullWidth ? "100%" : undefined,
              display: fullWidth ? (shouldCenterFullWidthContent ? "flex" : "block") : undefined,
              justifyContent: shouldCenterFullWidthContent ? "center" : undefined,
            }}
          >
            {children}
          </div>
        </div>
      </Root>
    );
  }
);

LiquidGlass.displayName = "LiquidGlass";
