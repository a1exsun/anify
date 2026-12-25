import { useState, type CSSProperties } from "react";
import { ChevronDown, ChevronUp, X } from "lucide-react";

import { ChatHistoryGlassPanel } from "./ChatHistoryGlassPanel";
import { LiquidGlass } from "./ui/liquid-glass";

interface ChatPanelLayoutProps {
  children: React.ReactNode;
  className?: string;
  onClose?: () => void;
  defaultExpanded?: boolean;
}

export function ChatPanelLayout({
  children,
  className,
  onClose,
  defaultExpanded = false,
}: ChatPanelLayoutProps) {
  const [isExpanded, setIsExpanded] = useState(defaultExpanded);
  const availablePanelHeight = "calc(var(--mobile-viewport-height) - 190px)";
  const minimumPanelHeight = "160px";
  const panelHeight = isExpanded
    ? `max(${minimumPanelHeight}, min(calc(100dvh - 190px), ${availablePanelHeight}))`
    : `min(320px, max(${minimumPanelHeight}, ${availablePanelHeight}))`;
  const panelStyle = {
    "--chat-panel-height": panelHeight,
  } as CSSProperties;

  return (
    <div
      className={`fixed inset-x-0 bottom-[calc(86px+var(--keyboard-inset-bottom))] z-[60] flex flex-col pointer-events-auto transition-all duration-300 h-[var(--chat-panel-height)] ${className ?? ""}`}
      style={panelStyle}
    >
      {/* Expand/Collapse button */}
      <div className="mx-auto mb-2 flex-shrink-0">
        <LiquidGlass onClick={() => setIsExpanded(!isExpanded)}>
          {isExpanded ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
        </LiquidGlass>
      </div>

      <div className="mx-4 flex-1 min-h-0 sm:mx-8 md:mx-16 lg:mx-40 xl:mx-60">
        <ChatHistoryGlassPanel
          className="h-full"
          overlay={onClose ? (
            <button
              type="button"
              className="absolute top-2 right-2 z-10 flex h-7 w-7 items-center justify-center rounded-full bg-white/10 text-white/70 transition-colors hover:bg-white/20 hover:text-white"
              onClick={onClose}
            >
              <X size={14} strokeWidth={2.5} />
            </button>
          ) : undefined}
        >
          {children}
        </ChatHistoryGlassPanel>
      </div>
    </div>
  );
}
