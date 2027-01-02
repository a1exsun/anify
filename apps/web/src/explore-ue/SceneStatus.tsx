import { useEffect, useState } from 'react';

import { useAppI18n } from '@/i18n/useAppI18n';

import type { SceneProgress } from './bridge';
import { remaining } from './timing';

export type SceneStage = 'save' | 'session' | 'connecting' | 'firstFrame' | 'playable';

export function SceneStatus({ stage, code, retry, progress, samples = [], start }: {
  progress?: SceneProgress & { at: number };
  samples?: number[];
  start?: number;
  stage: SceneStage | 'check'; code?: string; retry?: () => void }) {
  const { t } = useAppI18n();
  const [expanded, expand] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [copied, copy] = useState<boolean>();
  const playable = stage === 'playable';
  useEffect(() => {
    if (code || playable) return;
    const since = start ?? performance.now();
    setSeconds(0);
    const id = window.setInterval(() => setSeconds(Math.floor((performance.now() - since) / 1000)), 1000);
    return () => window.clearInterval(id);
  }, [stage, code, playable, start]);

  const action = 'rounded-lg bg-white/15 px-3 py-2 text-base hover:bg-white/25';
  if (playable && !code && !expanded) {
    return window.location.origin === import.meta.env.VITE_WEB_ORIGIN ? (
      <button className="fixed right-3 top-24 z-10 rounded-full border border-white/20 bg-black/45 px-3 py-2 text-base text-white backdrop-blur-md" onClick={() => expand(true)} type="button">
        {t('exploreUe.diagnostics')}
      </button>
    ) : null;
  }

  // Only bounded diagnostic fields. Never include URLs, player state or exception text.
  const browser = navigator.userAgent.match(/(?:Edg|Firefox|Chrome|Version)\/\d+/g)?.at(-1) ?? 'other';
  const minutes = stage === 'firstFrame' ? remaining(samples, seconds) : null;
  const age = progress ? Math.floor((performance.now() - progress.at) / 1000) : 0;
  const details = [
    'UE · ' + stage + (code ? ' · ' + code : ''),
    ...(progress ? [`cover=${progress.cover} · tier=${progress.tier} · frame=${+progress.frame} · bind=${+progress.bound}` + (playable ? '' : ' · last=' + age + 's')] : []),
    browser + ' · ' + window.innerWidth + '×' + window.innerHeight + ' @' + window.devicePixelRatio,
    'WebGPU API ' + (navigator.gpu ? '✓' : '×') + ' · COI ' + (crossOriginIsolated ? '✓' : '×'),
    (import.meta.env.VITE_RELEASE_SHA?.slice(0, 8) || 'local') + ' · ' + new Date().toISOString().slice(0, 19) + 'Z',
  ].join('\n');
  const slow = seconds >= 30;
  // The left side stays free for the music button, the top for the Dock.
  return (
    <div className={code ? 'mt-4' : 'fixed left-16 right-3 [@media(max-height:360px)]:left-64 bottom-[calc(4rem+var(--mobile-safe-bottom))] z-10 mx-auto max-h-[min(60%,calc(100%-10rem-var(--mobile-safe-top)-var(--mobile-safe-bottom)))] w-fit max-w-[90%] overflow-auto rounded-2xl border border-white/20 bg-black/85 p-4 text-center text-white'} data-testid="scene-status" data-stage={stage}>
      {!code && <p className="text-base" role="status">{t(stage === 'firstFrame' && progress ? 'exploreUe.phase.' + progress.cover : 'exploreUe.stage.' + stage)}
        {stage === 'firstFrame' && <span className="ml-2">{minutes && progress && age < 5
          ? t(minutes === 1 ? 'exploreUe.underMinute' : 'exploreUe.minutes', { minutes })
          : t('exploreUe.unknownTime')}</span>}</p>}
      <pre className="mt-2 select-text whitespace-pre-wrap break-all text-base leading-relaxed text-white/85">{details}</pre>
      {(code || playable || slow) && <>
        <p className="mt-2 text-base">{t('exploreUe.share')}</p>
        <div className="mt-2 flex flex-wrap justify-center gap-2">
          <button className={action} type="button" onClick={async () => {
            try { await navigator.clipboard.writeText(details); copy(true); } catch { copy(false); }
          }}>{t(copied === false ? "exploreUe.manual" : copied ? "exploreUe.copied" : "exploreUe.copy")}</button>
          {!code && retry && <button className={action} onClick={retry} type="button">{t('exploreUe.retry')}</button>}
          {playable && !code && <button className={action} onClick={() => expand(false)} type="button">{t('exploreUe.close')}</button>}
        </div>
      </>}
    </div>
  );
}
