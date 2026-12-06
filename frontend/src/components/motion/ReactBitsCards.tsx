import { useEffect, useRef, useState } from 'react'
import type { HTMLAttributes, MouseEvent, ReactNode } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import gsap from 'gsap'
import { Moon, Sun } from 'lucide-react'
import type { ThemeMode } from '@/lib/theme'
import { cn } from '@/lib/utils'
import type { RiskTier } from '@/types/app'

interface SpotlightCardProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode
  spotlightColor?: string
  dark?: boolean
}

export function SpotlightCard({
  children,
  className,
  spotlightColor = 'rgba(20, 184, 166, 0.16)',
  dark = false,
  onMouseMove,
  onMouseLeave,
  ...rest
}: SpotlightCardProps) {
  const cardRef = useRef<HTMLDivElement | null>(null)
  const [coords, setCoords] = useState<{ x: number; y: number } | null>(null)
  const [interactiveEnabled, setInteractiveEnabled] = useState(false)

  useEffect(() => {
    const pointerQuery = window.matchMedia('(pointer: fine)')
    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')

    const sync = () => {
      setInteractiveEnabled(pointerQuery.matches && !motionQuery.matches)
    }
    sync()
    pointerQuery.addEventListener('change', sync)
    motionQuery.addEventListener('change', sync)
    return () => {
      pointerQuery.removeEventListener('change', sync)
      motionQuery.removeEventListener('change', sync)
    }
  }, [])

  const handleMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    if (interactiveEnabled && cardRef.current) {
      const rect = cardRef.current.getBoundingClientRect()
      setCoords({ x: e.clientX - rect.left, y: e.clientY - rect.top })
    }
    onMouseMove?.(e)
  }

  const handleMouseLeave = (e: MouseEvent<HTMLDivElement>) => {
    setCoords(null)
    onMouseLeave?.(e)
  }

  return (
    <div
      ref={cardRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className={cn(
        'relative overflow-hidden rounded-[24px] transition-shadow duration-300',
        dark
          ? 'glass-dark text-slate-900 dark:text-slate-50'
          : 'glass-panel text-slate-900 dark:text-slate-100',
        className,
      )}
      {...rest}
    >
      {interactiveEnabled && coords && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 transition-opacity duration-200"
          style={{
            background: `radial-gradient(360px circle at ${coords.x}px ${coords.y}px, ${spotlightColor}, transparent 70%)`,
          }}
        />
      )}
      <div className="relative z-10">{children}</div>
    </div>
  )
}

interface BlurRevealTextProps {
  children: ReactNode
  as?: 'h1' | 'h2' | 'h3' | 'p' | 'span'
  className?: string
  delay?: number
}

export function BlurRevealText({
  children,
  as = 'h1',
  className,
  delay = 0,
}: BlurRevealTextProps) {
  const elRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    const node = elRef.current
    if (!node) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    const ctx = gsap.context(() => {
      if (reduced) {
        gsap.fromTo(
          node,
          { opacity: 0 },
          { opacity: 1, duration: 0.2, delay, ease: 'power1.out' },
        )
      } else {
        gsap.fromTo(
          node,
          { opacity: 0, y: 12, filter: 'blur(6px)' },
          {
            opacity: 1,
            y: 0,
            filter: 'blur(0px)',
            duration: 0.5,
            delay,
            ease: 'power3.out',
            clearProps: 'filter,transform',
          },
        )
      }
    }, elRef)

    return () => ctx.revert()
  }, [delay])

  const Tag = as
  return (
    <Tag
      ref={(el: HTMLElement | null) => {
        elRef.current = el
      }}
      className={className}
    >
      {children}
    </Tag>
  )
}

interface MotionSectionProps {
  sectionKey: string
  children: ReactNode
  className?: string
}

export function MotionSection({ sectionKey, children, className }: MotionSectionProps) {
  const prefersReduced = useReducedMotion()

  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={sectionKey}
        initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 12 }}
        animate={prefersReduced ? { opacity: 1 } : { opacity: 1, y: 0 }}
        exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -8 }}
        transition={
          prefersReduced
            ? { duration: 0.15 }
            : { type: 'spring', stiffness: 260, damping: 28 }
        }
        className={className}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  )
}

export function AnimatedCounter({ value }: { value: number }) {
  const [display, setDisplay] = useState(value)
  const prevValueRef = useRef(value)
  const prefersReduced = useReducedMotion()

  useEffect(() => {
    const startVal = prevValueRef.current
    if (prefersReduced || startVal === value) {
      prevValueRef.current = value
      return
    }
    const duration = 380
    const startTime = performance.now()
    let rafId = 0

    const step = (now: number) => {
      const progress = Math.min(1, (now - startTime) / duration)
      const eased = 1 - Math.pow(1 - progress, 3)
      const next = Math.round(startVal + (value - startVal) * eased)
      prevValueRef.current = next
      setDisplay(next)
      if (progress < 1) {
        rafId = window.requestAnimationFrame(step)
      }
    }

    rafId = window.requestAnimationFrame(step)
    return () => window.cancelAnimationFrame(rafId)
  }, [value, prefersReduced])

  return <>{prefersReduced ? value : display}</>
}

export function RiskConfidenceRing({
  score,
  tier,
}: {
  score: number
  tier: RiskTier
}) {
  const prefersReduced = useReducedMotion()
  const clamped = Math.min(1, Math.max(0, score))
  const pct = Math.round(clamped * 100)
  const radius = 24
  const circumference = 2 * Math.PI * radius
  const dashOffset = circumference * (1 - clamped)

  const strokeColor =
    tier === 'high' ? '#ef4444' : tier === 'moderate' ? '#f59e0b' : '#14b8a6'

  return (
    <div className="relative flex h-16 w-16 shrink-0 items-center justify-center">
      <svg className="h-16 w-16 -rotate-90" viewBox="0 0 60 60" aria-hidden="true">
        <circle
          cx="30"
          cy="30"
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth="5"
          className="text-slate-200 dark:text-white/12"
        />
        <motion.circle
          cx="30"
          cy="30"
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth="5"
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={prefersReduced ? { strokeDashoffset: dashOffset } : { strokeDashoffset: circumference }}
          animate={{ strokeDashoffset: dashOffset }}
          transition={{ duration: 0.7, ease: 'easeOut' }}
        />
      </svg>
      <span className="absolute text-xs font-bold tabular-nums text-slate-900 dark:text-white">
        {pct}%
      </span>
    </div>
  )
}

export function ThemeToggleButton({
  theme,
  onToggle,
  className,
}: {
  theme: ThemeMode
  onToggle: () => void
  className?: string
}) {
  const isDark = theme === 'dark'
  return (
    <button
      type="button"
      data-testid="theme-toggle-btn"
      onClick={onToggle}
      aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
      title={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
      className={cn(
        'flex h-9 w-9 items-center justify-center rounded-full border transition-colors cursor-pointer',
        'border-teal-900/15 bg-white/90 text-slate-800 hover:bg-teal-50',
        'dark:border-white/15 dark:bg-white/10 dark:text-teal-200 dark:hover:bg-white/18',
        className,
      )}
    >
      <motion.span
        key={theme}
        initial={{ rotate: -30, opacity: 0, scale: 0.8 }}
        animate={{ rotate: 0, opacity: 1, scale: 1 }}
        transition={{ duration: 0.22 }}
        className="flex items-center justify-center"
      >
        {isDark ? <Sun className="h-4 w-4 text-amber-300" /> : <Moon className="h-4 w-4 text-teal-700" />}
      </motion.span>
    </button>
  )
}
