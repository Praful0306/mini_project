import { ArrowLeft, Lock, ShieldCheck } from 'lucide-react'
import { SpotlightCard, ThemeToggleButton } from '@/components/motion/ReactBitsCards'
import { DermalBackdrop } from '@/components/three/DermalBackdrop'
import type { ThemeMode } from '@/lib/theme'

export interface LegalPageProps {
  doc: 'privacy' | 'terms'
  theme: ThemeMode
  onToggleTheme: () => void
  onBackHome: () => void
}

export function LegalPage({ doc, theme, onToggleTheme, onBackHome }: LegalPageProps) {
  const isPrivacy = doc === 'privacy'

  return (
    <div className="relative min-h-screen w-full overflow-x-hidden bg-[#eef6f5] text-slate-900 transition-colors duration-300 dark:bg-[#000000] dark:text-slate-50">
      <DermalBackdrop variant="ambient" theme={theme} />

      <div className="relative z-10 mx-auto flex min-h-screen max-w-4xl flex-col justify-between px-4 py-6 sm:px-8 sm:py-8">
        <header className="flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={onBackHome}
            className="flex items-center gap-3 text-left transition-opacity hover:opacity-90 cursor-pointer"
          >
            <img
              src="/dermaai-mark.png"
              alt="DermaAI emblem"
              className="h-10 w-10 rounded-2xl object-cover shadow-md shadow-teal-950/30 ring-1 ring-teal-400/35"
            />
            <div>
              <span className="text-base font-bold tracking-tight text-slate-900 dark:text-white">
                DermaAI
              </span>
              <p className="text-xs text-teal-700 dark:text-teal-300">Clinical Skin Triage &amp; Vault</p>
            </div>
          </button>

          <ThemeToggleButton theme={theme} onToggle={onToggleTheme} />
        </header>

        <main className="my-8">
          <SpotlightCard dark className="rounded-[28px] p-6 sm:p-8 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-white/12">
              <div className="space-y-1">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-teal-700 dark:text-teal-300">
                  {isPrivacy ? (
                    <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {isPrivacy ? 'Privacy Policy' : 'Terms of Service'}
                </span>
                <h1 className="text-2xl font-bold text-slate-900 dark:text-white sm:text-3xl">
                  {isPrivacy ? 'DermaAI Privacy & Data Protection' : 'DermaAI Educational Terms of Use'}
                </h1>
              </div>
              <button
                type="button"
                onClick={onBackHome}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-white/15 dark:bg-white/8 dark:text-white dark:hover:bg-white/14 cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Back to Home
              </button>
            </div>

            {isPrivacy ? (
              <div className="space-y-4 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                <p>
                  <strong className="text-slate-900 dark:text-white">1. Data We Collect:</strong> When you
                  sign in via Firebase Authentication (Google, Apple, Email, or Phone), we store your
                  basic profile identifier (`uid`, display name, email or phone) along with skin scans,
                  Grad-CAM crops, saved dermatologists, and prescriptions you explicitly choose to save in
                  your private Neon Postgres &amp; Object Storage vault.
                </p>
                <p>
                  <strong className="text-slate-900 dark:text-white">2. How Data Is Used:</strong> Uploaded
                  skin images are analyzed strictly to produce educational 9-class EfficientNet-B0 triage
                  insights and visual Grad-CAM heatmaps. Guest / Local Mode stores records only inside your
                  browser (`localStorage`) without creating a cloud account.
                </p>
                <p>
                  <strong className="text-slate-900 dark:text-white">3. Security &amp; Access:</strong> All API
                  vault routes require a valid Firebase ID token verified on our server. Presigned image URLs
                  expire automatically, and you may delete any saved scan, doctor, or prescription at any
                  time directly from your History Vault.
                </p>
                <p>
                  <strong className="text-slate-900 dark:text-white">4. Third-Party Services:</strong>{' '}
                  Authentication uses Google Firebase Auth; clinic lookup queries public OpenStreetMap /
                  Nominatim / Overpass APIs when requested by city name or optional GPS permission.
                </p>
              </div>
            ) : (
              <div className="space-y-4 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                <p>
                  <strong className="text-slate-900 dark:text-white">1. Educational Screening Only:</strong>{' '}
                  DermaAI provides automated visual pattern screening and symptom-triage education across
                  9 dermatological categories. It is <strong className="text-slate-900 dark:text-white">not</strong>{' '}
                  a medical device, clinical diagnosis, or substitute for an in-person dermatologist exam or
                  biopsy.
                </p>
                <p>
                  <strong className="text-slate-900 dark:text-white">2. User Responsibility:</strong> Always
                  seek prompt evaluation from a qualified healthcare professional for bleeding, fast-changing,
                  painful, or suspicious lesions regardless of AI risk confidence.
                </p>
                <p>
                  <strong className="text-slate-900 dark:text-white">3. Account &amp; Vault Content:</strong>{' '}
                  You retain ownership of any uploaded images and prescription logs saved in your vault and
                  may remove them permanently at any time.
                </p>
              </div>
            )}
          </SpotlightCard>
        </main>

        <footer className="text-center text-xs text-slate-600 dark:text-slate-400">
          DermaAI Educational Screening · EfficientNet-B0 (9 Classes)
        </footer>
      </div>
    </div>
  )
}
