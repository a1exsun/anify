import { useState } from 'react';

import { SECONDARY_BUTTON } from '@/adventure-entry/styles';
import { useAppI18n } from '@/i18n/useAppI18n';

/** How a player connects an AI that builds rooms. INSTRUCTIONS in apps/studio/worker/modules/tools.ts tells the AI the same. */
export function BuildRoomPanel() {
  const { t } = useAppI18n();
  return (
    <div className="space-y-4 text-base leading-7 text-white [overflow-wrap:anywhere]" data-testid="build-room">
      <p>{t('exploreUe.buildRoom.intro')}</p>
      <ol className="list-decimal space-y-5 pl-6">
        <li>
          {t('exploreUe.buildRoom.address')}
          <Copyable text={`${import.meta.env.VITE_WEB_ORIGIN}/studio/mcp`} />
        </li>
        <li className="space-y-2">
          <p>{t('exploreUe.buildRoom.connect')}</p>
          <p>{t('exploreUe.buildRoom.claude')}</p>
          <a className={`${SECONDARY_BUTTON} block text-center`} href="https://claude.ai/customize/connectors" rel="noopener noreferrer" target="_blank">
            {t('exploreUe.buildRoom.openClaude')}
          </a>
          <p>{t('exploreUe.buildRoom.others')}</p>
        </li>
        <li className="space-y-2">
          {t('exploreUe.buildRoom.say')}
          <Copyable text={t('exploreUe.buildRoom.prompt')} />
          <p>{t('exploreUe.buildRoom.watch')}</p>
        </li>
      </ol>
      <p className="text-white/75">{t('exploreUe.buildRoom.public')}</p>
    </div>
  );
}

function Copyable({ text }: { text: string }) {
  const { t } = useAppI18n();
  const [copied, setCopied] = useState<boolean>();
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setCopied(true); } catch { setCopied(false); }
  };
  return (
    <div className="mt-2 space-y-2">
      <p className="select-all rounded-xl border border-white/20 bg-black/25 px-3 py-2.5">{text}</p>
      <button className={SECONDARY_BUTTON} onClick={() => void copy()} type="button">
        <span aria-live="polite">{t(copied ? 'exploreUe.copied' : copied === false ? 'exploreUe.manual' : 'exploreUe.buildRoom.copy')}</span>
      </button>
    </div>
  );
}
