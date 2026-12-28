import { Loader2 } from 'lucide-react';
import { useRef, useState } from 'react';

import { GameOverlayPanel } from '@/components/GameOverlayPanel';
import { GlassButton } from '@/components/ui/glass-card';
import { useAppI18n } from '@/i18n/useAppI18n';

import type { PhotoFailure } from './page';

/** Says what becomes of the photos before the player chooses any. `onAdd` gives why none was added. */
export function PhotoPanel({ onAdd, onClose }: { onAdd: (files: File[]) => Promise<PhotoFailure | undefined>; onClose: () => void }) {
  const { t } = useAppI18n();
  const inputRef = useRef<HTMLInputElement>(null);
  const [adding, setAdding] = useState(false);
  const [failure, setFailure] = useState<PhotoFailure>();

  async function add(files: File[]) {
    if (!files.length) return;
    setAdding(true);
    setFailure(undefined);
    setFailure(await onAdd(files));
    setAdding(false);
  }

  return (
    <GameOverlayPanel closeOnBackdropClick={!adding} fitContentHeight onClose={onClose} title={t('create.photos.title')} widthClass="w-[92vw] max-w-[460px]">
      <div className="space-y-4 text-base leading-6 text-white/80">
        <p>{t('create.photos.rights')}</p>
        {failure && <p className="text-amber-200" role="alert">{t(`create.photos.failed.${failure}`)}</p>}
        <input
          ref={inputRef}
          accept="image/*"
          aria-label={t('create.photos.title')}
          hidden
          multiple
          onChange={({ target }) => {
            const files = [...target.files ?? []];
            // The same photo can be chosen again after a failure.
            target.value = '';
            void add(files);
          }}
          type="file"
        />
        {adding ? <p className="flex min-h-11 items-center justify-end gap-2" role="status"><Loader2 aria-hidden className="animate-spin" size={18} />{t('create.photos.adding')}</p> : (
          <div className="flex flex-wrap justify-end gap-3">
            <GlassButton className="min-h-11 px-4" onClick={onClose} variant="secondary">{t('common.cancel')}</GlassButton>
            <GlassButton className="min-h-11 px-4" onClick={() => inputRef.current!.click()}>{t('create.photos.choose')}</GlassButton>
          </div>
        )}
      </div>
    </GameOverlayPanel>
  );
}
