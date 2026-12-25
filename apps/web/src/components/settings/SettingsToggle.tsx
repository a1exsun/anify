import { useAppI18n } from '@/i18n/useAppI18n';

interface SettingsToggleProps {
  label: string;
  description?: string;
  value: boolean;
  onChange: (value: boolean) => void;
  testId?: string;
}

export function SettingsToggle({
  label,
  description,
  value,
  onChange,
  testId,
}: SettingsToggleProps) {
  const { t } = useAppI18n();
  return (
    <div className="flex items-center justify-between gap-4 py-3 border-b border-white/5 last:border-0">
      <div className="min-w-0">
        <div className="text-white">{label}</div>
        {description && (
          <div className="text-base text-white/50">{description}</div>
        )}
      </div>
      <button
        onClick={() => onChange(!value)}
        className={`relative w-12 h-6 shrink-0 rounded-full transition-all duration-300 ${
          value ? 'bg-white/60' : 'bg-white/20'
        }`}
        aria-label={t('common.toggleAria', { label })}
        aria-pressed={value}
        data-testid={testId}
      >
        <div
          className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-all duration-300 ${
            value ? 'left-7' : 'left-1'
          }`}
        />
      </button>
    </div>
  );
}
