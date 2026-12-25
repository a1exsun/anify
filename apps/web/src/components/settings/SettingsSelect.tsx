interface SettingsSelectOption {
  value: string;
  label: string;
}

interface SettingsSelectProps {
  label: string;
  description?: string;
  value: string;
  onChange: (value: string) => void;
  options: SettingsSelectOption[];
  disabled?: boolean;
  variant?: 'select' | 'buttons';
}

export function SettingsSelect({
  label,
  description,
  value,
  onChange,
  options,
  disabled = false,
  variant = 'select',
}: SettingsSelectProps) {
  return (
    <div className="py-3 border-b border-white/5 last:border-0">
      <div className="mb-2">
        <div className="text-white">{label}</div>
        {description && (
          <div className="text-base text-white/50">{description}</div>
        )}
      </div>
      {variant === 'buttons' ? (
        <div
          className="grid grid-cols-2 gap-2"
          role="group"
          aria-label={label}
        >
          {options.map((option) => {
            const isActive = option.value === value;

            return (
              <button
                key={option.value}
                type="button"
                disabled={disabled}
                aria-pressed={isActive}
                onClick={() => onChange(option.value)}
                className={`rounded-xl border px-4 py-3 text-base font-medium transition ${
                  isActive
                    ? 'border-white/40 bg-white/20 text-white shadow-[0_8px_30px_rgba(255,255,255,0.08)]'
                    : 'border-white/10 bg-white/5 text-white/72 hover:bg-white/10 hover:text-white'
                } disabled:cursor-not-allowed disabled:opacity-60`}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      ) : (
        <select
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          className="w-full px-4 py-3 rounded-xl bg-white/5 border border-white/10 text-white
            disabled:cursor-not-allowed disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-white/20
            [&>option]:bg-slate-800 [&>option]:text-white"
          aria-label={label}
        >
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}
