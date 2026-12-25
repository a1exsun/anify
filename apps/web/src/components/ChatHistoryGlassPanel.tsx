import type { ReactNode } from "react";

import { LiquidGlass } from "./ui/liquid-glass";

interface ChatHistoryGlassPanelProps {
  children: ReactNode;
  className?: string;
  contentClassName?: string;
  insetClassName?: string;
  overlay?: ReactNode;
}

export function ChatHistoryGlassPanel({
  children,
  className,
  contentClassName,
  insetClassName,
  overlay,
}: ChatHistoryGlassPanelProps) {
  return (
    <LiquidGlass
      className={`p-1 h-full [&_.glass]:h-full [&_.glass>div]:h-full ${className ?? ""}`.trim()}
      cornerRadius={20}
      fullWidth
      padding="5"
    >
      <div className={`relative flex h-full min-h-0 w-full flex-col overflow-hidden ${insetClassName ?? ""}`.trim()}>
        {overlay}
        <div className={`px-4 flex min-h-0 flex-1 flex-col overflow-y-auto px-1 py-1 ${contentClassName ?? ""}`.trim()}>
          <div className="flex flex-col gap-3">
            {children}
          </div>
        </div>
      </div>
    </LiquidGlass>
  );
}
