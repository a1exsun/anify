import { useId } from 'react';

interface SettingsInputProps {
  label: string;
  description?: string;
  error?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  /** Hides what is typed. */
  secret?: boolean;
}

export function SettingsInput({ label, description, error, value, onChange, placeholder, secret = false }: SettingsInputProps) {
  const id = useId();
  return (
    <div className="py-3 border-b border-white/5 last:border-0">
      <label className="block mb-2 text-white" htmlFor={id}>{label}</label>
      <input
        id={id}
        type={secret ? 'password' : 'text'}
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        aria-invalid={error ? true : undefined}
        aria-describedby={`${id}-note`}
        className="w-full px-4 py-3 rounded-xl bg-white/5 border border-white/10 text-base text-white placeholder:text-white/40
          focus:outline-none focus:ring-2 focus:ring-white/20"
      />
      <div id={`${id}-note`}>
        {error
          ? <p className="mt-2 text-base text-amber-200" role="alert">{error}</p>
          : description && <p className="mt-2 text-base text-white/50">{description}</p>}
      </div>
    </div>
  );
}
