import { createContext, type MouseEventHandler, type ReactNode } from 'react'

interface DockProps { children: ReactNode; className?: string; clickFeedback?: boolean; direction?: 'bottom' | 'middle' | 'top'; iconMagnification?: number }
interface DockIconProps { children: ReactNode; className?: string; id?: string; onClick?: MouseEventHandler<HTMLDivElement> }
interface LiquidGlassProps {
  aberrationIntensity?: number; backgroundColor?: string; blurAmount?: number; children: ReactNode; className?: string; cornerRadius?: number; displacementScale?: number
  fullWidth?: boolean; fullWidthContentLayout?: 'stretch'; mode?: 'prominent'; padding?: string
}

/**
 * Places for three original components that are not in this repository, because their sources or licences are not cleared:
 * the glass, and the dock base with its magnification and click effect. They take the same properties, so the originals fit in
 * unchanged. Until then plain boxes hold the content. They are not a replacement design.
 */
export const Slots = createContext({
  Dock: ({ children, className = 'w-max' }: DockProps): ReactNode => <div className={`flex items-center gap-4 rounded-2xl bg-black/40 p-2 ${className}`}>{children}</div>,
  DockIcon: ({ children, className = '', id, onClick }: DockIconProps): ReactNode => <div className={`flex size-10 cursor-pointer items-center justify-center ${className}`} id={id} onClick={onClick}>{children}</div>,
  LiquidGlass: ({ children, className = '' }: LiquidGlassProps): ReactNode => <div className={`bg-neutral-800 ${className}`}>{children}</div>,
})
