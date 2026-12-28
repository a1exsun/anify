import { useNavigate } from '@tanstack/react-router';
import { ClipboardList, Gamepad2, ListOrdered, Map, ScrollText } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { type ReactNode, useState } from 'react';

import { useTriedDraft } from '@/create/useTriedDraft';
import { useAppI18n } from '@/i18n/useAppI18n';
import { cn } from '@/lib/utils';
import { usePanelStore } from '@/stores/panelStore';
import type { PanelType } from '@/types';

import { Dock, DockIcon } from './ui/dock';

export type BattleDockSection = 'timeline' | 'battle-log';

interface BattleDockProps {
  activeSection: BattleDockSection | null;
  onActiveSectionChange: (section: BattleDockSection | null) => void;
  battleLogContent?: ReactNode;
  timelineContent?: ReactNode;
}

export function BattleDock({
  activeSection,
  onActiveSectionChange,
  battleLogContent,
  timelineContent,
}: BattleDockProps) {
  const { t } = useAppI18n();
  const navigate = useNavigate();
  const draftId = useTriedDraft();
  const [isExiting, setIsExiting] = useState(false);
  const openPanelStore = usePanelStore((state) => state.openPanel);
  const closePanel = usePanelStore((state) => state.closePanel);
  const activePanel = usePanelStore((state) => state.activePanel);

  const sectionContent = activeSection === 'timeline' ? timelineContent : activeSection === 'battle-log' ? battleLogContent : null;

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

  const handleGoHome = () => {
    closeLocalSection();
    setIsExiting(true);
  };

  const handleAnimationComplete = () => {
    if (isExiting) {
      navigate(draftId ? { to: '/create/$draftId', params: { draftId } } : { to: '/' });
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
      <Dock>
        <DockIcon Icon={ListOrdered} active={activeSection === 'timeline'} label={t('battle.dock.timeline')} onClick={() => toggleSection('timeline')} />
        <DockIcon Icon={ScrollText} active={activeSection === 'battle-log'} label={t('battle.dock.log')} onClick={() => toggleSection('battle-log')} />
        <DockIcon Icon={Gamepad2} active center label={t(draftId ? 'create.back' : 'home.dock.home')} onClick={handleGoHome} />
        <DockIcon Icon={ClipboardList} active={activePanel === 'tasks'} label={t('panel.game.tasks')} onClick={() => openPanel('tasks')} />
        <DockIcon Icon={Map} active={activePanel === 'map'} label={t('panel.game.map')} onClick={() => openPanel('map')} />

        <AnimatePresence initial={false}>
          {sectionContent && (
            <motion.div
              key={activeSection}
              animate={{ opacity: 1, y: 0 }}
              className={cn('pointer-events-auto absolute left-0 top-full z-10 mt-3 rounded-2xl border border-white/20 bg-stone-950/90 px-4 py-3 shadow-xl', activeSection === 'battle-log' && 'w-full')}
              data-testid="battle-dock-list"
              exit={{ opacity: 0, y: -8 }}
              initial={{ opacity: 0, y: -8 }}
              onClick={closeLocalSection}
              transition={{ duration: 0.18, ease: 'easeOut' }}
            >
              {sectionContent}
            </motion.div>
          )}
        </AnimatePresence>
      </Dock>
    </motion.nav>
  );
}
