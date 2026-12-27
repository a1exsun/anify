import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';

import { draftSearch } from '@/explore-ue/draft';
import { CharacterCreation } from '@/components/landing/CharacterCreation';
import { LanguageSelection } from '@/components/landing/LanguageSelection';
import { MatrixGridBackground } from '@/components/ui/MatrixGridBackground';
import {
  clearResetWorldOnboarding,
  isResetWorldOnboardingPending,
} from '@/lib/resetWorldFlow';
import { useSettingsStore } from '@/stores/settingsStore';
import type { Language } from '@/stores/settingsStore';
import { api } from '@/lib/api';
import { createIdempotencyKey } from '@/lib/idempotency';
import { parseRemoteSaveEnvelope, setRemoteSaveRecord } from '@/lib/remote-save-v2';
import { mutateSave, reloadSave } from '@/hooks/useSave';

export const Route = createFileRoute('/landing')({
  component: LandingPage,
  validateSearch: draftSearch,
});

type LandingStep = 'language' | 'character';

function LandingPage() {
  const navigate = useNavigate();
  const { room } = Route.useSearch();
  const updateDisplay = useSettingsStore((state) => state.updateDisplay);
  const [step, setStep] = useState<LandingStep>(() => (
    isResetWorldOnboardingPending() ? 'character' : 'language'
  ));

  const handleLanguageSelected = (language: Language) => {
    updateDisplay({ language });
    setStep('character');
  };

  const handleCharacterCreated = async (name: string) => {
    const language = useSettingsStore.getState().display.language;
    try {
      const envelope = parseRemoteSaveEnvelope(await api.request('/v1/player/save', {
        method: 'POST',
        body: JSON.stringify({ name, language }),
        idempotencyKey: createIdempotencyKey('save-initialize'),
      }));
      setRemoteSaveRecord(envelope.record, envelope);
      await mutateSave(envelope.record?.game ?? null, false);
    } catch (error) {
      // Engine creates one save only, so after a lost answer another attempt would be refused forever.
      if (!await reloadSave().catch(() => null)) throw error;
    }

    clearResetWorldOnboarding();
    navigate(room ? { to: '/explore', search: { room } } : { to: '/' });
  };

  return (
    <div className="relative flex min-h-[100dvh] flex-col items-center justify-center overflow-hidden bg-[#0a0a0f]">
      <MatrixGridBackground />

      <div className="relative z-10 mx-auto flex w-full max-w-xs flex-col items-center px-6">
        <div className="w-full">
          <AnimatePresence mode="wait">
            {step === 'language' && (
              <motion.div key="language" exit={{ opacity: 0, y: -20 }} transition={{ duration: 0.3 }}>
                <LanguageSelection onComplete={handleLanguageSelected} />
              </motion.div>
            )}

            {step === 'character' && (
              <motion.div key="character" exit={{ opacity: 0, y: -20 }} transition={{ duration: 0.3 }}>
                <CharacterCreation onComplete={handleCharacterCreated} />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
