import type { ReactNode } from 'react';

interface SettingsSliderProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  icon?: ReactNode;
  min?: number;
  max?: number;
  step?: number;
  format?: (value: number) => string;
}

export function SettingsSlider({
  label,
  value,
  onChange,
  icon,
  min = 0,
  max = 100,
  step = 1,
  format = (shown) => `${shown}%`,
}: SettingsSliderProps) {
  return (
    <div className="space-y-2 py-3 border-b border-white/5 last:border-0">
      <div className="flex justify-between items-center">
        <span className="text-white/80 flex items-center gap-2">
          {icon && <span>{icon}</span>}
          {label}
        </span>
        <span className="text-white font-medium">{format(value)}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full h-2 bg-white/10 rounded-full appearance-none cursor-pointer
          [&::-webkit-slider-thumb]:appearance-none
          [&::-webkit-slider-thumb]:w-4
          [&::-webkit-slider-thumb]:h-4
          [&::-webkit-slider-thumb]:bg-white
          [&::-webkit-slider-thumb]:rounded-full
          [&::-webkit-slider-thumb]:shadow-lg
          [&::-moz-range-thumb]:w-4
          [&::-moz-range-thumb]:h-4
          [&::-moz-range-thumb]:bg-white
          [&::-moz-range-thumb]:rounded-full
          [&::-moz-range-thumb]:border-0"
        aria-label={label}
      />
    </div>
  );
}
