import { useState, type CSSProperties } from "react";
import { ChevronDown, ChevronUp, X } from "lucide-react";

import { ChatHistoryGlassPanel } from "./ChatHistoryGlassPanel";
import { LiquidGlass } from "./ui/liquid-glass";
import { PlayingPlanLine } from "@/create/ChatGPT";
import { useAppI18n } from "@/i18n/useAppI18n";

interface ChatPanelLayoutProps {
  children: React.ReactNode;
  onClose: () => void;
}

export function ChatPanelLayout({ children, onClose }: ChatPanelLayoutProps) {
  const { t } = useAppI18n();
  const [isExpanded, setIsExpanded] = useState(false);
  const availablePanelHeight = "calc(var(--mobile-viewport-height) - 190px)";
  const minimumPanelHeight = "160px";
  // Below the buttons on the right, which end 244px from the top, or a short screen covers the one that closes the chat.
  const collapsedPanelHeight = "min(320px, calc(100dvh - 342px))";
  const panelHeight = isExpanded
    ? `max(${minimumPanelHeight}, min(calc(100dvh - 190px), ${availablePanelHeight}))`
    : `max(${minimumPanelHeight}, min(${collapsedPanelHeight}, ${availablePanelHeight}))`;
  const panelStyle = {
    "--chat-panel-height": panelHeight,
  } as CSSProperties;

  return (
    <div
      className="fixed inset-x-0 bottom-[calc(86px+var(--keyboard-inset-bottom))] z-[60] flex flex-col pointer-events-none transition-all duration-300 h-[var(--chat-panel-height)]"
      style={panelStyle}
    >
      <div className="pointer-events-auto mx-auto mb-2 flex flex-shrink-0 items-center gap-3">
        <LiquidGlass onClick={() => setIsExpanded(!isExpanded)}>
          {isExpanded ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
        </LiquidGlass>
        {/* The expanded panel covers the button of the menu that closes the chat. */}
        {isExpanded && (
          <LiquidGlass onClick={onClose}>
            <X size={20} />
            <span className="sr-only">{t("home.menu.close")}</span>
          </LiquidGlass>
        )}
      </div>

      <div className="pointer-events-auto mx-4 flex-1 min-h-0 sm:mx-8 md:mx-16 lg:mx-40 xl:mx-60">
        <ChatHistoryGlassPanel className="h-full">
          {children}
        </ChatHistoryGlassPanel>
      </div>
      <div className="pointer-events-auto mx-4 pt-1 empty:hidden sm:mx-8 md:mx-16 lg:mx-40 xl:mx-60"><PlayingPlanLine /></div>
    </div>
  );
}
