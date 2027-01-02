import { useNavigate } from "@tanstack/react-router";
import { motion } from "motion/react";
import { useState, type ReactNode } from "react";

import { useTriedDraft } from "@/create/useTriedDraft";
import { useAppI18n } from "@/i18n/useAppI18n";
import { isE2EMode } from "@/lib/e2e-mode";

import { Dock } from "./ui/dock";

/** The Dock at the top of a page that is played. It slides away before the way home, which leads back to a draft that is being tried out. */
export function TopDock({ children, className }: {
  children: (home: { label: string; onClick: () => void }) => ReactNode;
  className?: string;
}) {
  const { t } = useAppI18n();
  const navigate = useNavigate();
  const draftId = useTriedDraft();
  const [isExiting, setIsExiting] = useState(false);

  return (
    <motion.nav
      className="top-nav"
      data-testid="game-top-nav-root"
      style={{ zIndex: 9999 }}
      initial={isE2EMode() ? false : { y: -100, opacity: 0 }}
      animate={isExiting ? { y: -100, opacity: 0 } : { y: 0, opacity: 1 }}
      exit={{ y: -100, opacity: 0 }}
      transition={{ type: "spring", stiffness: 300, damping: 30 }}
      onAnimationComplete={() => {
        if (isExiting) void navigate(draftId ? { to: "/create/$draftId", params: { draftId } } : { to: "/" });
      }}
    >
      <Dock className={className}>
        {children({ label: t(draftId ? "create.back" : "home.dock.home"), onClick: () => setIsExiting(true) })}
      </Dock>
    </motion.nav>
  );
}
