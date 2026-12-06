import { useEffect, useState } from 'react'
import { Lottie } from 'lottie-react'
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  Loader2,
  Mail,
  ShieldCheck,
} from 'lucide-react'
import verifiedCheckAnimation from '@/assets/lottie/verifiedCheck.json'
import { SpotlightCard, ThemeToggleButton } from '@/components/motion/ReactBitsCards'
import { DermalBackdrop } from '@/components/three/DermalBackdrop'
import {
  PasswordInput,
  PasswordStrengthMeter,
} from '@/components/ui/PasswordStrengthMeter'
import { evaluatePasswordStrength } from '@/lib/passwordStrength'
import { Button, Input } from '@/components/ui/primitives'
import {
  applyEmailActionCode,
  completePasswordReset,
  sendEmailReset,
  verifyResetActionCode,
} from '@/lib/firebase'
import type { ThemeMode } from '@/lib/theme'
import { cn } from '@/lib/utils'
import type { LangCode } from '@/types/app'

export interface AuthActionPageProps {
  initialMode: 'resetPassword' | 'verifyEmail' | 'requestReset'
  initialOobCode?: string
  initialEmail?: string
  lang: LangCode
  onLangChange: (l: LangCode) => void
  theme: ThemeMode
  onToggleTheme: () => void
  onBackToLogin: (prefillEmail?: string, notice?: string) => void
}

const LANG_OPTIONS: { code: LangCode; label: string }[] = [
  { code: 'en', label: 'EN' },
  { code: 'hi', label: 'HI' },
  { code: 'kn', label: 'KN' },
]

function extractOobCode(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed.includes('oobCode=')) return trimmed
  try {
    const url = new URL(trimmed)
    return url.searchParams.get('oobCode') || trimmed
  } catch {
    const match = trimmed.match(/oobCode=([^&]+)/)
    return match ? decodeURIComponent(match[1]) : trimmed
  }
}

export function AuthActionPage({
  initialMode,
  initialOobCode = '',
  initialEmail = '',
  lang,
  onLangChange,
  theme,
  onToggleTheme,
  onBackToLogin,
}: AuthActionPageProps) {
  const [mode, setMode] = useState<'resetPassword' | 'verifyEmail' | 'requestReset'>(initialMode)
  const [oobCodeInput, setOobCodeInput] = useState(initialOobCode)
  const [accountEmail, setAccountEmail] = useState(initialEmail)
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [checkingCode, setCheckingCode] = useState(Boolean(initialOobCode))
  const [submitting, setSubmitting] = useState(false)
  const [completed, setCompleted] = useState(false)
  const [resetEmailSent, setResetEmailSent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [infoMsg, setInfoMsg] = useState<string | null>(null)

  const reducedMotion =
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false

  useEffect(() => {
    if (!initialOobCode) return
    let cancelled = false

    const runActionCheck = async () => {
      try {
        if (initialMode === 'verifyEmail') {
          await applyEmailActionCode(initialOobCode)
          if (!cancelled) {
            setCompleted(true)
            setInfoMsg('Your email address has been verified. You can now sign in to DermaAI.')
          }
        } else {
          const email = await verifyResetActionCode(initialOobCode)
          if (!cancelled && email) {
            setAccountEmail(email)
          }
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : 'This action link is invalid or has expired. Request a new link below.',
          )
        }
      } finally {
        if (!cancelled) setCheckingCode(false)
      }
    }

    void runActionCheck()
    return () => {
      cancelled = true
    }
  }, [initialMode, initialOobCode])

  const strength = evaluatePasswordStrength(newPassword)
  const passwordsMatch = Boolean(confirmPassword) && newPassword === confirmPassword

  const handleRequestResetLink = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setInfoMsg(null)
    if (!accountEmail.trim()) {
      setError('Enter your registered email address first.')
      return
    }
    setSubmitting(true)
    try {
      const delivery = await sendEmailReset(accountEmail)
      setResetEmailSent(true)
      setInfoMsg(
        delivery === 'custom-smtp'
          ? `Branded DermaAI reset link sent to ${accountEmail.trim()}. Clicking it in your Gmail opens this dark reset page directly.`
          : `Reset email sent to ${accountEmail.trim()}. Check your Inbox & Spam folder (or paste the emailed link under "Have reset link/code?" to finish inside this UI).`,
      )
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to send reset email.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleSaveNewPassword = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setInfoMsg(null)

    const cleanCode = extractOobCode(oobCodeInput)
    if (!cleanCode) {
      setError('Paste your Firebase reset link or code first.')
      return
    }
    if (!strength.hasMin8) {
      setError('Please choose at least 8 characters (recommended minimum) for your new password.')
      return
    }
    if (!strength.hasAlphaMixed || !strength.hasNumber || !strength.hasSpecial) {
      setError('Use upper & lowercase letters, a number (0-9), and a special symbol (!@#$%) for a strong password.')
      return
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match. Re-enter both fields identically.')
      return
    }

    setSubmitting(true)
    try {
      const verifiedEmail = await verifyResetActionCode(cleanCode).catch(() => accountEmail)
      await completePasswordReset(cleanCode, newPassword)
      if (verifiedEmail) setAccountEmail(verifiedEmail)
      setCompleted(true)
      if (window.location.search.includes('oobCode=')) {
        window.history.replaceState({}, '', '/')
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to update password.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="relative min-h-screen w-full overflow-x-hidden bg-[#eef6f5] text-slate-900 transition-colors duration-300 dark:bg-[#000000] dark:text-slate-50">
      <DermalBackdrop variant="login" theme={theme} />

      <div className="relative z-10 mx-auto flex min-h-screen max-w-6xl flex-col justify-between px-4 py-6 sm:px-8 sm:py-8">
        {/* Top bar matching Homepage UI */}
        <header className="flex flex-wrap items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => onBackToLogin(accountEmail)}
            className="flex items-center gap-3 text-left transition-opacity hover:opacity-90 cursor-pointer"
          >
            <img
              src="/dermaai-mark.png"
              alt="DermaAI emblem"
              className="h-11 w-11 rounded-2xl object-cover shadow-md shadow-teal-950/30 ring-1 ring-teal-400/35"
            />
            <div>
              <span className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
                DermaAI
              </span>
              <p className="text-xs text-teal-700 dark:text-teal-300">
                Clinical Skin Triage &amp; Vault
              </p>
            </div>
          </button>

          <div className="flex items-center gap-2">
            <ThemeToggleButton theme={theme} onToggle={onToggleTheme} />
            <div
              className="flex items-center gap-1 rounded-full border border-teal-900/15 bg-white/85 p-1 backdrop-blur-md dark:border-white/15 dark:bg-slate-900/60"
              role="group"
              aria-label="Language selection"
            >
              {LANG_OPTIONS.map((item) => (
                <button
                  key={item.code}
                  type="button"
                  onClick={() => onLangChange(item.code)}
                  className={cn(
                    'min-h-[34px] rounded-full px-3 text-xs font-semibold transition-colors cursor-pointer',
                    lang === item.code
                      ? 'bg-teal-700 text-white dark:bg-teal-600'
                      : 'text-slate-700 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white',
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </header>

        {/* Centered Editorial Obsidian Vault Action Card */}
        <main className="my-auto flex items-center justify-center py-4 sm:py-6">
          <div className="w-full max-w-lg space-y-5">
            <div className="text-center space-y-2">
              <span className="inline-flex items-center gap-2 rounded-full border border-teal-700/25 bg-teal-50/90 px-3.5 py-1 text-xs font-semibold text-teal-900 dark:border-white/15 dark:bg-white/6 dark:text-teal-200">
                <ShieldCheck className="h-3.5 w-3.5 text-teal-700 dark:text-teal-300" aria-hidden="true" />
                <span>Encrypted Firebase Account Security</span>
              </span>
              <h1 className="text-3xl font-bold tracking-[-0.03em] text-slate-900 dark:text-white sm:text-4xl">
                {mode === 'verifyEmail' ? (
                  <>
                    Verify your{' '}
                    <span className="font-editorial font-serif italic font-normal text-teal-700 dark:text-teal-200">
                      account
                    </span>
                    .
                  </>
                ) : (
                  <>
                    Reset your{' '}
                    <span className="font-editorial font-serif italic font-normal text-teal-700 dark:text-teal-200">
                      password
                    </span>
                    .
                  </>
                )}
              </h1>
            </div>

            <SpotlightCard
              dark
              spotlightColor="rgba(255, 255, 255, 0.16)"
              className="rounded-[28px] p-6 sm:p-8"
            >
              {checkingCode ? (
                <div className="flex flex-col items-center justify-center gap-3 py-10 text-center">
                  <Loader2 className="h-8 w-8 animate-spin text-teal-600 dark:text-teal-300" aria-hidden="true" />
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                    Verifying your secure reset link...
                  </p>
                </div>
              ) : completed ? (
                <div className="space-y-5 text-center py-2">
                  <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-emerald-400/30 bg-emerald-500/15">
                    <Lottie
                      src={verifiedCheckAnimation}
                      autoplay={!reducedMotion}
                      loop={false}
                      className="h-12 w-12"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                      {mode === 'verifyEmail' ? 'Email Verified!' : 'Password Updated'}
                    </h2>
                    <p className="text-sm text-slate-600 dark:text-slate-300">
                      {infoMsg ||
                        (accountEmail
                          ? `Your DermaAI password for ${accountEmail} has been updated cleanly.`
                          : 'Your DermaAI Vault password has been updated cleanly.')}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="lg"
                    onClick={() =>
                      onBackToLogin(
                        accountEmail,
                        mode === 'verifyEmail'
                          ? 'Email verified — sign in below.'
                          : 'Password updated! Sign in with your new password.',
                      )
                    }
                    className="w-full justify-center"
                  >
                    <span>Return to DermaAI Sign In</span>
                  </Button>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Account Pill when email is known */}
                  {accountEmail && mode === 'resetPassword' && (
                    <div className="flex items-center justify-between gap-2 rounded-2xl border border-teal-900/12 bg-teal-50/75 px-3.5 py-2.5 dark:border-white/12 dark:bg-white/6">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <Mail className="h-4 w-4 shrink-0 text-teal-700 dark:text-teal-300" aria-hidden="true" />
                        <span className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                          {accountEmail}
                        </span>
                      </div>
                      <span className="shrink-0 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                        Verified Request
                      </span>
                    </div>
                  )}

                  {/* Mode toggle between Send Link & Enter New Password */}
                  <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-white/10">
                    <span className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-teal-700 dark:text-teal-300">
                      <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                      {mode === 'requestReset' ? 'Step 1 · Send Reset Email' : 'Step 2 · Create Strong Password'}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setMode((m) => (m === 'requestReset' ? 'resetPassword' : 'requestReset'))
                      }
                      className="text-xs font-semibold text-slate-600 hover:text-teal-700 dark:text-slate-300 dark:hover:text-teal-300 cursor-pointer"
                    >
                      {mode === 'requestReset' ? 'Have reset link/code?' : 'Need a new email?'}
                    </button>
                  </div>

                  {error && (
                    <div
                      role="alert"
                      className="flex items-start gap-2.5 rounded-xl border border-red-300 bg-red-50 p-3.5 text-sm text-red-900 dark:border-red-400/40 dark:bg-red-950/70 dark:text-red-100"
                    >
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-300" aria-hidden="true" />
                      <span>{error}</span>
                    </div>
                  )}

                  {infoMsg && (
                    <div
                      role="status"
                      className="flex items-start gap-2.5 rounded-xl border border-teal-300 bg-teal-50 p-3.5 text-sm text-teal-900 dark:border-teal-400/35 dark:bg-teal-950/65 dark:text-teal-100"
                    >
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-700 dark:text-teal-300" aria-hidden="true" />
                      <span>{infoMsg}</span>
                    </div>
                  )}

                  {mode === 'requestReset' ? (
                    <form onSubmit={handleRequestResetLink} className="space-y-3.5">
                      <div className="space-y-1.5">
                        <label
                          htmlFor="reset-request-email"
                          className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                        >
                          Registered Email Address
                        </label>
                        <Input
                          id="reset-request-email"
                          type="email"
                          required
                          placeholder="you@example.com"
                          value={accountEmail}
                          onChange={(e) => setAccountEmail(e.target.value)}
                          autoComplete="email"
                        />
                      </div>

                      <Button
                        type="submit"
                        size="lg"
                        disabled={submitting}
                        className="w-full justify-center"
                      >
                        {submitting ? (
                          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        ) : (
                          <Mail className="h-4 w-4" aria-hidden="true" />
                        )}
                        <span>{resetEmailSent ? 'Resend Reset Link' : 'Send Reset Link'}</span>
                      </Button>

                      <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                        Already received the Firebase email? Copy the link or code from your email and click{' '}
                        <button
                          type="button"
                          onClick={() => {
                            setMode('resetPassword')
                            setError(null)
                          }}
                          className="font-semibold text-teal-700 underline dark:text-teal-300 cursor-pointer"
                        >
                          Have reset link/code?
                        </button>{' '}
                        to finish setting your password in this dark UI.
                      </p>
                    </form>
                  ) : (
                    <form onSubmit={handleSaveNewPassword} className="space-y-3.5">
                      {!initialOobCode && (
                        <div className="space-y-1.5">
                          <label
                            htmlFor="reset-oob-input"
                            className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                          >
                            Reset Link URL or Verification Code
                          </label>
                          <Input
                            id="reset-oob-input"
                            type="text"
                            required
                            placeholder="Paste full reset link from email or oobCode"
                            value={oobCodeInput}
                            onChange={(e) => setOobCodeInput(e.target.value)}
                          />
                        </div>
                      )}

                      <div className="space-y-1.5">
                        <label
                          htmlFor="reset-new-password"
                          className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                        >
                          New Password
                        </label>
                        <PasswordInput
                          id="reset-new-password"
                          required
                          minLength={8}
                          placeholder="Create a strong 8+ character password"
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          autoComplete="new-password"
                        />
                      </div>

                      {/* Live Password Strength Meter (Weak/Fair/Good/Strong + 8+ / Alpha / Number / Symbol) */}
                      <PasswordStrengthMeter password={newPassword} />

                      <div className="space-y-1.5">
                        <label
                          htmlFor="reset-confirm-password"
                          className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                        >
                          Confirm New Password
                        </label>
                        <PasswordInput
                          id="reset-confirm-password"
                          required
                          minLength={8}
                          placeholder="Re-enter your new password"
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          autoComplete="new-password"
                        />
                        {confirmPassword && (
                          <p
                            className={cn(
                              'text-[11px] font-medium',
                              passwordsMatch
                                ? 'text-emerald-700 dark:text-emerald-300'
                                : 'text-red-600 dark:text-red-300',
                            )}
                          >
                            {passwordsMatch ? 'Passwords match' : 'Passwords do not match yet'}
                          </p>
                        )}
                      </div>

                      <Button
                        type="submit"
                        size="lg"
                        disabled={submitting}
                        className="w-full justify-center"
                      >
                        {submitting ? (
                          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        ) : (
                          <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                        )}
                        <span>Save New Password</span>
                      </Button>
                    </form>
                  )}

                  <div className="border-t border-slate-200 pt-3 dark:border-white/10">
                    <button
                      type="button"
                      onClick={() => onBackToLogin(accountEmail)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-teal-700 dark:text-slate-300 dark:hover:text-teal-300 cursor-pointer"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Back to Sign In Vault</span>
                    </button>
                  </div>
                </div>
              )}
            </SpotlightCard>
          </div>
        </main>

        <footer className="text-center text-xs text-slate-600 dark:text-slate-400">
          DermaAI Educational Screening · EfficientNet-B0 (9 Classes) · Always consult a licensed dermatologist for clinical decisions.
        </footer>
      </div>
    </div>
  )
}
