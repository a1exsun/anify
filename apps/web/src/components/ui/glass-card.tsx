import * as React from 'react'
import { cn } from '@/lib/utils'

interface GlassCardProps extends React.HTMLAttributes<HTMLDivElement> {
    variant?: 'default' | 'hover' | 'glow' | 'dark'
    size?: 'sm' | 'md'
}

const GlassCard = ({ className, variant = 'default', size = 'md', children, ...props }: GlassCardProps) => {
        const sizeClasses = {
            sm: 'p-3 rounded-xl',
            md: 'p-4 rounded-xl',
        }

        const variantClasses = {
            default: 'bg-white/5 border border-white/10 backdrop-blur-xl dark:bg-black/40 dark:border-white/10',
            hover: 'bg-white/5 border border-white/10 backdrop-blur-xl hover:bg-white/10 hover:border-white/20 transition-all duration-300 dark:bg-black/40 dark:border-white/10 dark:hover:bg-black/55 dark:hover:border-white/20',
            glow: 'bg-white/5 border border-white/15 backdrop-blur-xl shadow-[0_0_30px_rgba(255,255,255,0.08)] hover:shadow-[0_0_40px_rgba(255,255,255,0.15)] transition-all duration-300 dark:bg-black/40 dark:border-white/10 dark:shadow-[0_18px_60px_rgba(0,0,0,0.26)] dark:hover:shadow-[0_22px_70px_rgba(0,0,0,0.34)]',
            dark: 'bg-black/40 border border-white/10 backdrop-blur-xl',
        }

        return (
            <div
                data-ui-feedback={props.onClick ? 'glass' : undefined}
                className={cn(
                    'relative overflow-hidden',
                    sizeClasses[size],
                    variantClasses[variant],
                    className
                )}
                {...props}
            >
                {/* Liquid glass shine effect */}
                <div className="absolute inset-0 bg-gradient-to-br from-white/10 via-transparent to-transparent pointer-events-none" />
                <div className="relative z-10">{children}</div>
            </div>
        )
}

const GlassContainer = ({ className, children, ...props }: React.HTMLAttributes<HTMLDivElement>) => {
        return (
            <div
                className={cn(
                    'flex min-h-0 flex-1 w-full flex-col overflow-y-auto dock-page-room p-4 md:p-6 lg:p-8',
                    className
                )}
                {...props}
            >
                {children}
            </div>
        )
}

function GlassGrid({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
    return <div className={cn('grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-6 lg:grid-cols-3', className)} {...props} />
}

interface GlassButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
    variant?: 'primary' | 'secondary' | 'ghost' | 'danger'
    size?: 'sm' | 'md'
}

const GlassButton = ({ className, variant = 'primary', size = 'md', children, ...props }: GlassButtonProps) => {
        const sizeClasses = {
            sm: 'px-2.5 py-1 text-base rounded-lg',
            md: 'px-3 py-1.5 text-base rounded-lg',
        }

        const variantClasses = {
            primary:
                'bg-white/20 text-white font-semibold hover:bg-white/30 border border-white/30 hover:border-white/50 shadow-[0_0_20px_rgba(255,255,255,0.1)] hover:shadow-[0_0_30px_rgba(255,255,255,0.2)] backdrop-blur-md dark:bg-black/45 dark:border-white/20 dark:hover:bg-black/60 dark:hover:border-white/30 dark:shadow-[0_14px_40px_rgba(0,0,0,0.28)]',
            secondary:
                'bg-white/10 text-white border border-white/20 hover:bg-white/20 hover:border-white/30 dark:bg-black/35 dark:border-white/15 dark:hover:bg-black/50 dark:hover:border-white/25',
            ghost: 'bg-transparent text-white/70 hover:text-white hover:bg-white/10 dark:hover:bg-black/40',
            danger:
                'bg-(--danger-bg) text-(--danger-text) border border-red-500/30 hover:border-red-500/50',
        }

        return (
            <button
                data-ui-feedback={variant === 'danger' || variant === 'ghost' ? 'subtle' : 'glass'}
                className={cn(
                    'transition-all duration-300 backdrop-blur-sm font-medium',
                    sizeClasses[size],
                    variantClasses[variant],
                    className
                )}
                {...props}
            >
                {children}
            </button>
        )
}

function GlassBadge({ className, ...props }: React.HTMLAttributes<HTMLSpanElement>) {
    return (
        <span
            className={cn(
                'inline-flex items-center px-2.5 py-0.5 rounded-full text-base font-medium border backdrop-blur-sm bg-white/10 text-white/80 border-white/20 dark:bg-black/40 dark:border-white/15',
                className
            )}
            {...props}
        />
    )
}

interface ProgressBarProps extends React.HTMLAttributes<HTMLDivElement> {
    value: number
    max: number
    variant: 'hp' | 'mp' | 'sp' | 'exp'
    size?: 'sm' | 'md'
}

const GlassProgressBar = ({ className, value, max, variant, size = 'md', ...props }: ProgressBarProps) => {
        const percentage = Math.min((value / max) * 100, 100)

        const sizeClasses = {
            sm: 'h-2',
            md: 'h-4',
        }

        const variantClasses = {
            hp: 'bg-gradient-to-r from-red-600 to-red-400',
            mp: 'bg-gradient-to-r from-blue-600 to-blue-400',
            sp: 'bg-gradient-to-r from-green-600 to-green-400',
            exp: 'bg-gradient-to-r from-purple-600 to-purple-400',
        }

        return (
            <div className={cn('relative', className)} {...props}>
                <div
                    className={cn(
                        'w-full bg-black/40 rounded-full overflow-hidden border border-white/10',
                        sizeClasses[size]
                    )}
                >
                    <div
                        className={cn(
                            'h-full rounded-full transition-all duration-500 shadow-lg',
                            variantClasses[variant]
                        )}
                        style={{ width: `${percentage}%` }}
                    />
                </div>
            </div>
        )
}

export {
    GlassCard,
    GlassContainer,
    GlassGrid,
    GlassButton,
    GlassBadge,
    GlassProgressBar,
}
