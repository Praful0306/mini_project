import { Check, Circle, Eye, EyeOff } from 'lucide-react'
import * as React from 'react'
import { evaluatePasswordStrength } from '@/lib/passwordStrength'
import { cn } from '@/lib/utils'

export interface PasswordInputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'> {
  wrapperClassName?: string
}

export function PasswordInput({
  className,
  wrapperClassName,
  ...props
}: PasswordInputProps) {
  const [visible, setVisible] = React.useState(false)

  return (
    <div className={cn('relative', wrapperClassName)}>
      <input
        {...props}
        type={visible ? 'text' : 'password'}
        className={cn(
          'flex min-h-[44px] w-full rounded-xl border border-slate-300 bg-white/95 pl-3.5 pr-11 py-2 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-teal-600 focus:outline-none dark:border-white/18 dark:bg-white/8 dark:text-white dark:placeholder:text-slate-400 dark:focus:border-teal-400',
          className,
        )}
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? 'Hide password' : 'Show password'}
        aria-pressed={visible}
        className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-slate-800 dark:text-slate-300 dark:hover:bg-white/12 dark:hover:text-white cursor-pointer"
      >
        {visible ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
      </button>
    </div>
  )
}

export function PasswordStrengthMeter({ password }: { password: string }) {
  const info = evaluatePasswordStrength(password)

  const activeBars =
    info.level === 'strong'
      ? 4
      : info.level === 'good'
        ? 3
        : info.level === 'fair'
          ? 2
          : info.level === 'weak'
            ? 1
            : 0

  const barHex =
    info.level === 'strong'
      ? '#10b981'
      : info.level === 'good'
        ? '#2dd4bf'
        : info.level === 'fair'
          ? '#f59e0b'
          : '#ef4444'

  const labelColor =
    info.level === 'strong'
      ? 'text-emerald-700 dark:text-emerald-300'
      : info.level === 'good'
        ? 'text-teal-700 dark:text-teal-300'
        : info.level === 'fair'
          ? 'text-amber-700 dark:text-amber-300'
          : info.level === 'weak'
            ? 'text-red-700 dark:text-red-300'
            : 'text-slate-500 dark:text-slate-400'

  const rules = [
    { ok: info.hasMin8, text: '8+ chars (recommended)' },
    { ok: info.hasAlphaMixed, text: 'Upper & lower letters (A-z)' },
    { ok: info.hasNumber, text: 'Number (0-9)' },
    { ok: info.hasSpecial, text: 'Special symbol (!@#$%)' },
  ]

  return (
    <div
      aria-live="polite"
      data-testid="password-strength-meter"
      className="space-y-2 rounded-xl border border-slate-200/90 bg-slate-50/90 p-3 dark:border-white/12 dark:bg-white/5"
    >
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-medium text-slate-600 dark:text-slate-300">Password strength</span>
        <span className={cn('font-semibold', labelColor)}>{info.label}</span>
      </div>

      {/* 4-segment strength bar */}
      <div className="grid grid-cols-4 gap-1.5" aria-hidden="true">
        {[0, 1, 2, 3].map((idx) => (
          <div
            key={idx}
            style={idx < activeBars ? { backgroundColor: barHex } : undefined}
            className={cn(
              'h-2 rounded-full transition-colors duration-75',
              idx < activeBars ? 'shadow-[0_0_10px_rgba(255,255,255,0.2)]' : 'bg-slate-200 dark:bg-white/12',
            )}
          />
        ))}
      </div>

      {/* Live checklist */}
      <div className="grid grid-cols-2 gap-x-2 gap-y-1 pt-0.5">
        {rules.map((r) => (
          <div
            key={r.text}
            className={cn(
              'flex items-center gap-1.5 text-[11px] font-medium transition-colors',
              r.ok
                ? 'text-emerald-700 dark:text-emerald-300'
                : 'text-slate-500 dark:text-slate-400',
            )}
          >
            {r.ok ? (
              <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            ) : (
              <Circle className="h-3 w-3 shrink-0 opacity-60" aria-hidden="true" />
            )}
            <span className="truncate">{r.text}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
