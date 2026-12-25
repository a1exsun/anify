import { useNavigate } from '@tanstack/react-router';
import { ClipboardList, Gamepad2, ListOrdered, Map, ScrollText } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { type ReactNode, useState } from 'react';

import { usePanelStore } from '@/stores/panelStore';
import type { PanelType } from '@/types';

import { Dock, DockIcon } from './ui/dock';

export type BattleDockSection = 'timeline' | 'battle-log';

interface BattleDockProps {
  activeSection: BattleDockSection | null;
  onActiveSectionChange: (section: BattleDockSection | null) => void;
  battleLogContent?: ReactNode;
  onCenterClick?: () => void;
  timelineContent?: ReactNode;
}

export function BattleDock({
  activeSection,
  onActiveSectionChange,
  battleLogContent,
  onCenterClick,
  timelineContent,
}: BattleDockProps) {
  const navigate = useNavigate();
  const [isExiting, setIsExiting] = useState(false);
  const openPanelStore = usePanelStore((state) => state.openPanel);
  const closePanel = usePanelStore((state) => state.closePanel);
  const activePanel = usePanelStore((state) => state.activePanel);

  const closeLocalSection = () => {
    onActiveSectionChange(null);
  };

  const openPanel = (type: PanelType) => {
    closeLocalSection();
    openPanelStore(type);
  };

  const toggleSection = (section: BattleDockSection) => {
    closePanel();
    onActiveSectionChange(activeSection === section ? null : section);
  };

  const iconStroke = (target: BattleDockSection | PanelType) => {
    const isActive =
      target === 'timeline' || target === 'battle-log'
        ? activeSection === target
        : activePanel?.panelType === target;

    return isActive ? 'url(#battle-dock-gradient)' : 'white';
  };

  const handleGoHome = () => {
    closeLocalSection();
    if (onCenterClick) {
      onCenterClick();
      return;
    }
    setIsExiting(true);
  };

  const handleAnimationComplete = () => {
    if (isExiting) {
      navigate({ to: '/' });
    }
  };

  return (
    <motion.nav
      className="top-nav"
      data-testid="battle-top-nav-root"
      style={{ zIndex: 230 }}
      initial={{ y: -100, opacity: 0 }}
      animate={isExiting ? { y: -100, opacity: 0 } : { y: 0, opacity: 1 }}
      exit={{ y: -100, opacity: 0 }}
      transition={{ type: 'spring', stiffness: 300, damping: 30 }}
      onAnimationComplete={handleAnimationComplete}
    >
      <svg height="0" style={{ position: 'absolute' }} width="0">
        <defs>
          <linearGradient
            id="battle-dock-gradient"
            gradientUnits="userSpaceOnUse"
            x1="12"
            x2="12"
            y1="2"
            y2="22"
          >
            <stop offset="11%" stopColor="#ffb60b" />
            <stop offset="55%" stopColor="#FFFF00" />
            <stop offset="88%" stopColor="#e5e4e2" />
            <stop offset="100%" stopColor="#FFFFFF" />
          </linearGradient>
        </defs>
      </svg>

      <Dock direction="middle" iconMagnification={50}>
        <DockIcon data-ui-feedback="glass" onClick={() => toggleSection('timeline')}>
          <div className="flex size-full cursor-pointer items-center justify-center">
            <ListOrdered style={{ stroke: iconStroke('timeline') }} />
          </div>
          <AnimatePresence initial={false}>
            {activeSection === 'timeline' && timelineContent ? (
              <motion.div
                animate={{ opacity: 1, y: 0 }}
                className="pointer-events-auto absolute left-0 top-full z-10 mt-3 rounded-2xl border border-white/20 bg-stone-950/90 px-4 py-3 shadow-xl"
                data-testid="battle-dock-list"
                exit={{ opacity: 0, y: -8 }}
                initial={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.18, ease: 'easeOut' }}
              >
                {timelineContent}
              </motion.div>
            ) : null}
          </AnimatePresence>
        </DockIcon>

        <DockIcon data-ui-feedback="glass" onClick={() => toggleSection('battle-log')}>
          <div className="flex size-full cursor-pointer items-center justify-center">
            <ScrollText style={{ stroke: iconStroke('battle-log') }} />
          </div>
          <AnimatePresence initial={false}>
            {activeSection === 'battle-log' && battleLogContent ? (
              <motion.div
                animate={{ opacity: 1, y: 0 }}
                className="pointer-events-auto absolute left-0 top-full z-10 mt-3 w-full rounded-2xl border border-white/20 bg-stone-950/90 px-4 py-3 shadow-xl"
                data-testid="battle-dock-list"
                exit={{ opacity: 0, y: -8 }}
                initial={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.18, ease: 'easeOut' }}
              >
                {battleLogContent}
              </motion.div>
            ) : null}
          </AnimatePresence>
        </DockIcon>

        <DockIcon data-ui-feedback="glass" className="scale-130" onClick={handleGoHome}>
          <Gamepad2 style={{ stroke: 'url(#battle-dock-gradient)' }} />
        </DockIcon>

        <DockIcon data-ui-feedback="glass" onClick={() => openPanel('tasks')}>
          <div className="flex size-full cursor-pointer items-center justify-center">
            <ClipboardList style={{ stroke: iconStroke('tasks') }} />
          </div>
        </DockIcon>

        <DockIcon data-ui-feedback="glass" onClick={() => openPanel('map')}>
          <div className="flex size-full cursor-pointer items-center justify-center">
            <Map style={{ stroke: iconStroke('map') }} />
          </div>
        </DockIcon>
      </Dock>
    </motion.nav>
  );
}
