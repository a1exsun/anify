import { useEffect, useState } from 'react';
import { useAppI18n } from '@/i18n/useAppI18n';

export function MediaElapsedTime({ startedAt }: { startedAt: number | null }) {
  const { t } = useAppI18n();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (startedAt === null) return;
    setNow(Date.now());
    const interval = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, [startedAt]);
  return startedAt === null ? t('common.waiting')
    : t('common.time.secondsShort', { count: Math.max(0, Math.floor((now - startedAt) / 1000)) });
}
