import { cn } from '@/lib/utils';

interface ItemIconProps {
  icon: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZES = {
  sm: 'w-8 h-8',
  md: 'w-10 h-10',
  lg: 'w-12 h-12',
} as const;

const IMG_SIZES = {
  sm: 'w-6 h-6',
  md: 'w-8 h-8',
  lg: 'w-10 h-10',
} as const;

const TEXT_SIZES = {
  sm: 'text-lg',
  md: 'text-xl',
  lg: 'text-2xl',
} as const;

export function ItemIcon({ icon, size = 'md', className }: ItemIconProps) {
  const isUrl = icon.startsWith('http') || icon.startsWith('/');

  return (
    <div className={cn(
      SIZES[size],
      'rounded-lg bg-black/30 flex items-center justify-center border border-white/10 shrink-0',
      className,
    )}>
      {isUrl ? (
        <img src={icon} alt="" className={cn(IMG_SIZES[size], 'object-contain')} />
      ) : (
        <span className={TEXT_SIZES[size]}>{icon}</span>
      )}
    </div>
  );
}
