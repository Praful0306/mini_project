import * as React from 'react'
import gsap from 'gsap'
import { Lottie } from 'lottie-react'
import { motion } from 'motion/react'
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CalendarClock,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  FileText,
  History,
  Printer,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  Sun,
} from 'lucide-react'
import scanPulseAnimation from '@/assets/lottie/scanPulse.json'
import {
  AnimatedCounter,
  RiskConfidenceRing,
  SpotlightCard,
} from '@/components/motion/ReactBitsCards'
import { CenterCropCamera, type SkinPhotoQualityResult } from '@/components/scan/CenterCropCamera'
import { GradCamCompare } from '@/components/scan/GradCamCompare'
import { Badge, Button, Card, Input } from '@/components/ui/primitives'
import { getDiseaseTranslation, TRANSLATIONS } from '@/data/translations'
import {
  buildAppointmentEventFromPrescription,
  buildGoogleCalendarUrl,
  downloadCalendarIcs,
  getUpcomingAppointments,
} from '@/lib/calendar'
import { createCompactThumbnail, saveScan, type SaveScanInput } from '@/lib/vaultStore'
import type {
  AppUser,
  LangCode,
  PredictResponse,
  PrescriptionRecord,
  RiskTier,
  ScanRecord,
} from '@/types/app'

export interface DashboardPageProps {
  user: AppUser
  lang: LangCode
  scans: ScanRecord[]
  prescriptions: PrescriptionRecord[]
  doctorsCount: number
  onScanSaved: (scan: ScanRecord) => void
  onOpenDoctors: (suggestedCity?: string) => void
  onOpenHistory: () => void
  onOpenCalendar: () => void
  onBackHome?: () => void
}

type RedFlagKey = 'bleeding' | 'growing' | 'painFever'

const SPOT_PRESETS = ['Face', 'Neck', 'Arm', 'Hand', 'Leg', 'Back'] as const
const TRIGGER_OPTIONS = ['Heat / Sweat', 'Stress', 'New Product', 'Sun Exposure'] as const

function getUrgencyWindowLabel(tier: RiskTier): string {
  if (tier === 'high') return 'Urgency: Prompt Specialist Review (Within 48–72 hrs)'
  if (tier === 'moderate') return 'Urgency: Retake Clearly or Book Check-Up This Week'
  return 'Urgency: Routine Self-Monitor (Re-scan if it changes)'
}

export function DashboardPage({
  user,
  lang,
  scans,
  prescriptions,
  doctorsCount,
  onScanSaved,
  onOpenDoctors,
  onOpenHistory,
  onOpenCalendar,
  onBackHome,
}: DashboardPageProps) {
  const prescriptionsCount = prescriptions.length
  const t = TRANSLATIONS[lang].ui
  const rootRef = React.useRef<HTMLDivElement | null>(null)

  const [selectedFile, setSelectedFile] = React.useState<File | null>(null)
  const [previewUrl, setPreviewUrl] = React.useState<string>('')
  const [spotLabel, setSpotLabel] = React.useState('')
  const [selectedTriggers, setSelectedTriggers] = React.useState<string[]>([])
  const [redFlags, setRedFlags] = React.useState<Record<RedFlagKey, boolean>>({
    bleeding: false,
    growing: false,
    painFever: false,
  })

  const [analyzing, setAnalyzing] = React.useState(false)
  const [analyzeError, setAnalyzeError] = React.useState('')
  const [result, setResult] = React.useState<PredictResponse | null>(null)
  const [showAllScores, setShowAllScores] = React.useState(false)
  const [savingVault, setSavingVault] = React.useState(false)
  const [savedNotice, setSavedNotice] = React.useState(false)
  const [capturedRedFlags, setCapturedRedFlags] = React.useState<string[]>([])
  const [capturedSpot, setCapturedSpot] = React.useState('')
  const [capturedTriggers, setCapturedTriggers] = React.useState<string[]>([])
  const [scannedAtLabel, setScannedAtLabel] = React.useState('')
  const [photoQuality, setPhotoQuality] = React.useState<SkinPhotoQualityResult>({
    status: 'idle',
    issues: [],
  })
  const [allowPoorOverride, setAllowPoorOverride] = React.useState(false)

  // Staggered GSAP entrance for KPI cards and evenly split panels
  React.useEffect(() => {
    const root = rootRef.current
    if (!root) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduced) return

    const ctx = gsap.context(() => {
      gsap.from('.dash-kpi', {
        y: 12,
        opacity: 0,
        duration: 0.28,
        stagger: 0.04,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
      })
      gsap.from('.dash-panel', {
        y: 14,
        opacity: 0,
        duration: 0.32,
        stagger: 0.06,
        delay: 0.04,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
      })
    }, root)

    return () => ctx.revert()
  }, [])

  // Revoke preview ObjectURL cleanly on change or unmount
  React.useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl)
      }
    }
  }, [previewUrl])

  const handleSelectFile = (file: File) => {
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl)
    }
    const nextUrl = URL.createObjectURL(file)
    setSelectedFile(file)
    setPreviewUrl(nextUrl)
    setAnalyzeError('')
    setSavedNotice(false)
    setAllowPoorOverride(false)
  }

  const handleClearFile = () => {
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl)
    }
    setSelectedFile(null)
    setPreviewUrl('')
    setAnalyzeError('')
    setAllowPoorOverride(false)
    setPhotoQuality({ status: 'idle', issues: [] })
  }

  const toggleFlag = (key: RedFlagKey) => {
    setRedFlags((prev) => ({ ...prev, [key]: !prev[key] }))
  }

  const activeRedFlagLabels = React.useMemo(() => {
    const list: string[] = []
    if (redFlags.bleeding) list.push(t.redFlagBleeding)
    if (redFlags.growing) list.push(t.redFlagGrowing)
    if (redFlags.painFever) list.push(t.redFlagPainFever)
    return list
  }, [redFlags, t.redFlagBleeding, t.redFlagGrowing, t.redFlagPainFever])

  const highRiskCount = React.useMemo(
    () => scans.filter((s) => s.riskTier === 'high').length,
    [scans],
  )

  const handleAnalyze = async () => {
    if (!selectedFile || analyzing) return
    setAnalyzing(true)
    setAnalyzeError('')
    setSavedNotice(false)
    setShowAllScores(false)

    const currentFlags = [...activeRedFlagLabels]
    const currentSpot = spotLabel.trim().slice(0, 80)
    const currentTriggers = [...selectedTriggers]
    setCapturedRedFlags(currentFlags)
    setCapturedSpot(currentSpot)
    setCapturedTriggers(currentTriggers)

    try {
      const formData = new FormData()
      formData.append('image', selectedFile)

      const res = await fetch('/predict', {
        method: 'POST',
        body: formData,
      })

      const body = (await res.json()) as PredictResponse & { error?: string }
      if (!res.ok) {
        throw new Error(body.error || t.analyzeErrorFallback)
      }

      setResult(body)
      setScannedAtLabel(new Date().toLocaleString())

      const top = body.results[0]
      if (top) {
        const escalated = currentFlags.length > 0
        const effectiveTier: RiskTier =
          escalated || body.risk.tier === 'high' ? 'high' : body.risk.tier
        const urgencyWindow = getUrgencyWindowLabel(effectiveTier)
        const riskLabel = (
          effectiveTier === 'high'
            ? t.riskHighTitle
            : effectiveTier === 'moderate'
              ? t.riskModerateTitle
              : t.riskLowTitle
        ).slice(0, 140)

        setSavingVault(true)
        try {
          const compactThumb = await createCompactThumbnail(body.shown, 112)
          const payload: SaveScanInput = {
            topClass: top.name.slice(0, 100),
            riskTier: effectiveTier,
            riskLabel,
            confidence: Math.min(1, Math.max(0, Number(top.score) || 0)),
            redFlags: currentFlags.slice(0, 5),
            scores: body.results.slice(0, 9).map((r) => ({
              name: r.name,
              score: Math.min(1, Math.max(0, Number(r.score) || 0)),
            })),
            ...(currentSpot ? { spotLabel: currentSpot } : {}),
            ...(currentTriggers.length > 0 ? { triggers: currentTriggers } : {}),
            urgencyWindow,
            ...(compactThumb && compactThumb.length <= 145000
              ? { thumbnail: compactThumb }
              : {}),
            ...(body.shown ? { shownDataUrl: body.shown } : {}),
            ...(body.heat ? { heatDataUrl: body.heat } : {}),
          }
          const saved = await saveScan(user, payload)
          onScanSaved(saved)
          setSavedNotice(true)
        } catch {
          // Do not block scan visibility if vault persistence fails offline
        } finally {
          setSavingVault(false)
        }
      }
    } catch (err) {
      setAnalyzeError(err instanceof Error ? err.message : t.analyzeErrorFallback)
    } finally {
      setAnalyzing(false)
    }
  }

  const toggleTrigger = (trigger: string) => {
    setSelectedTriggers((prev) =>
      prev.includes(trigger) ? prev.filter((item) => item !== trigger) : [...prev, trigger],
    )
  }

  const upcomingAppointments = React.useMemo(
    () => getUpcomingAppointments(prescriptions),
    [prescriptions],
  )
  const nextAppointment = upcomingAppointments[0] ?? null
  const nextEvent = nextAppointment
    ? buildAppointmentEventFromPrescription(nextAppointment.prescription)
    : null

  const effectiveTier: RiskTier | null = React.useMemo(() => {
    if (!result) return null
    if (capturedRedFlags.length > 0 || result.risk.tier === 'high') return 'high'
    return result.risk.tier
  }, [result, capturedRedFlags])

  const topResult = result?.results[0] ?? null
  const topDisease = topResult ? getDiseaseTranslation(lang, topResult.name) : null
  const displayedScores = result
    ? showAllScores
      ? result.results
      : result.results.slice(0, 3)
    : []

  return (
    <div ref={rootRef} className="space-y-6">
      {onBackHome && (
        <div className="no-print flex flex-wrap items-center justify-between gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="back-to-home-btn"
            onClick={onBackHome}
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Home Page</span>
          </Button>
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            01 · Main Clinical Dashboard
          </span>
        </div>
      )}

      {/* Overview KPI Strip — 4 Equal Animated Glass Cards */}
      <section aria-label="Overview metrics" className="no-print grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <SpotlightCard className="dash-kpi glass-panel rounded-2xl p-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-slate-600 dark:text-slate-300">{t.totalScans}</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
              <AnimatedCounter value={scans.length} />
            </p>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-teal-700/15 bg-teal-50 text-teal-700 dark:border-teal-400/25 dark:bg-teal-500/20 dark:text-teal-300">
            <Activity className="h-5 w-5" />
          </div>
        </SpotlightCard>

        <SpotlightCard className="dash-kpi glass-panel rounded-2xl p-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-slate-600 dark:text-slate-300">{t.highRiskAlerts}</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-red-600 dark:text-red-300">
              <AnimatedCounter value={highRiskCount} />
            </p>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-red-200 bg-red-50 text-red-600 dark:border-red-400/25 dark:bg-red-500/20 dark:text-red-300">
            <ShieldAlert className="h-5 w-5" />
          </div>
        </SpotlightCard>

        <SpotlightCard className="dash-kpi glass-panel rounded-2xl p-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-600 dark:text-slate-300">{t.savedPrescriptions}</p>
            <div className="mt-1 flex items-baseline gap-2">
              <p className="text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                <AnimatedCounter value={prescriptionsCount} />
              </p>
              <button
                type="button"
                onClick={onOpenHistory}
                className="text-xs font-semibold text-teal-700 hover:underline dark:text-teal-300 dark:hover:text-white cursor-pointer"
              >
                {t.viewHistory}
              </button>
            </div>
          </div>
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-400/25 dark:bg-amber-500/20 dark:text-amber-300">
            <FileText className="h-5 w-5" />
          </div>
        </SpotlightCard>

        <SpotlightCard className="dash-kpi glass-panel rounded-2xl p-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-600 dark:text-slate-300">{t.savedDoctors}</p>
            <div className="mt-1 flex items-baseline gap-2">
              <p className="text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                <AnimatedCounter value={doctorsCount} />
              </p>
              <button
                type="button"
                onClick={() => onOpenDoctors()}
                className="text-xs font-semibold text-teal-700 hover:underline dark:text-teal-300 dark:hover:text-white cursor-pointer"
              >
                {t.findDoctors}
              </button>
            </div>
          </div>
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-400/25 dark:bg-emerald-500/20 dark:text-emerald-300">
            <Stethoscope className="h-5 w-5" />
          </div>
        </SpotlightCard>
      </section>

      {/* Upcoming Dermatology Follow-Up Reminder Banner (always accessible) */}
      {nextAppointment && nextEvent ? (
        <div
          data-testid="upcoming-appointment-banner"
          className="no-print glass-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-teal-500/35 px-4 py-3"
        >
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-teal-400/30 bg-teal-500/15 text-teal-700 dark:text-teal-300">
              <CalendarClock className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-teal-700 dark:text-teal-300">
                  Upcoming Follow-Up · {nextAppointment.countdownLabel}
                </span>
                <Badge variant={nextAppointment.isSoonOrToday ? 'moderate' : 'low'}>
                  {nextAppointment.prescription.followUpDate}
                  {nextAppointment.prescription.followUpTime
                    ? ` · ${nextAppointment.prescription.followUpTime}`
                    : ''}
                </Badge>
              </div>
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                {nextAppointment.prescription.doctorName}
                {nextAppointment.prescription.clinicName
                  ? ` · ${nextAppointment.prescription.clinicName}`
                  : ''}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <a
              href={buildGoogleCalendarUrl(nextEvent)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-teal-600 dark:bg-teal-600 dark:hover:bg-teal-500"
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Add to Google Calendar</span>
            </a>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => downloadCalendarIcs(nextEvent)}
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>.ics Reminder</span>
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={onOpenCalendar}>
              <span>Open Calendar</span>
            </Button>
          </div>
        </div>
      ) : (
        <div
          data-testid="calendar-quick-strip"
          className="no-print glass-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-teal-500/25 px-4 py-3"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-teal-400/30 bg-teal-500/15 text-teal-700 dark:text-teal-300">
              <CalendarClock className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-teal-700 dark:text-teal-300">
                Hospital Report &amp; Follow-Up Calendar
              </p>
              <p className="text-sm text-slate-700 dark:text-slate-200">
                Upload a hospital report and pick how many months/weeks or exact date &amp; time — DermaAI auto-schedules your recheck-up.
              </p>
            </div>
          </div>
          <Button type="button" size="sm" variant="secondary" onClick={onOpenCalendar}>
            <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Upload Report &amp; Auto-Schedule</span>
          </Button>
        </div>
      )}

      {/* Evenly Split 50% / 50% Animated Dashboard Workspace */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:items-stretch">
        {/* Left Half (50%): Photo + Red Flags + Analyze CTA */}
        <Card className="dash-panel no-print flex h-full flex-col justify-between space-y-5">
          <div className="space-y-5">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">{t.scanWorkspaceTitle}</h2>
                <Badge variant="default" className="gap-1">
                  <Sparkles className="h-3 w-3" />
                  {t.noGateNote}
                </Badge>
              </div>
              <p className="text-sm text-slate-600 dark:text-slate-300">{t.scanWorkspaceSubtitle}</p>
            </div>

            {/* Pre-Scan Rear Camera & Diffuse Lighting Coach */}
            <div className="flex items-start gap-2 rounded-xl border border-teal-900/12 bg-teal-50/75 px-3 py-2 text-xs text-teal-950 dark:border-white/12 dark:bg-white/5 dark:text-slate-200">
              <Sun className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-700 dark:text-teal-300" aria-hidden="true" />
              <span>
                <strong>Lens Coach:</strong> Prefer rear camera · Disable beauty smoothing · Use even daylight without harsh flash.
              </span>
            </div>

            <CenterCropCamera
              lang={lang}
              selectedFile={selectedFile}
              previewUrl={previewUrl}
              onSelectFile={handleSelectFile}
              onClear={handleClearFile}
              onQualityChange={setPhotoQuality}
            />

            {/* Optional Body Spot & Flare Trigger Chips (Zero Clutter) */}
            <div className="space-y-2.5 rounded-2xl border border-slate-200/80 bg-white/70 p-3.5 dark:border-white/12 dark:bg-white/5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-800 dark:text-white">
                  Body Spot &amp; Triggers (Optional — helps timeline compare)
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {SPOT_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setSpotLabel((prev) => (prev === preset ? '' : preset))}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                      spotLabel === preset
                        ? 'bg-teal-700 text-white dark:bg-teal-500 dark:text-slate-950'
                        : 'border border-slate-300/80 bg-white text-slate-700 hover:bg-teal-50 dark:border-white/15 dark:bg-white/8 dark:text-slate-200 dark:hover:bg-white/15'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
                <Input
                  value={spotLabel}
                  onChange={(e) => setSpotLabel(e.target.value)}
                  placeholder="Or custom spot (e.g., Left Forearm)"
                  aria-label="Body spot location"
                  className="mt-1 min-h-[34px] text-xs"
                />
              </div>
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {TRIGGER_OPTIONS.map((tr) => {
                  const active = selectedTriggers.includes(tr)
                  return (
                    <button
                      key={tr}
                      type="button"
                      onClick={() => toggleTrigger(tr)}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                        active
                          ? 'border border-amber-400/60 bg-amber-500/20 text-amber-900 dark:text-amber-200'
                          : 'border border-slate-300/70 bg-white/60 text-slate-600 hover:bg-slate-100 dark:border-white/12 dark:bg-white/6 dark:text-slate-300'
                      }`}
                    >
                      {active ? `✓ ${tr}` : tr}
                    </button>
                  )
                })}
              </div>
            </div>

            {/* 3-Checkbox Red-Flag Quick Check */}
            <fieldset className="rounded-2xl border border-red-200 bg-red-50/70 p-4 space-y-2.5 dark:border-red-400/30 dark:bg-red-950/35">
              <legend className="px-1 text-sm font-semibold text-red-900 dark:text-red-200">
                {t.redFlagHeading}
              </legend>
              <p className="text-xs text-red-800/85 dark:text-red-200/80">{t.redFlagSubheading}</p>

              <div className="space-y-2 pt-1">
                {(
                  [
                    { key: 'bleeding', label: t.redFlagBleeding },
                    { key: 'growing', label: t.redFlagGrowing },
                    { key: 'painFever', label: t.redFlagPainFever },
                  ] as const
                ).map((item) => (
                  <label
                    key={item.key}
                    className="flex items-center gap-2.5 rounded-xl border border-red-200/70 bg-white/85 px-3 py-2 text-sm font-medium text-slate-800 cursor-pointer hover:bg-white transition-colors dark:border-white/12 dark:bg-white/6 dark:text-slate-100 dark:hover:bg-white/12"
                  >
                    <input
                      type="checkbox"
                      checked={redFlags[item.key]}
                      onChange={() => toggleFlag(item.key)}
                      className="h-4 w-4 rounded border-red-300 accent-red-600 dark:accent-red-500 cursor-pointer"
                    />
                    <span>{item.label}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          </div>

          <div className="space-y-2 pt-1">
            {photoQuality.status === 'poor' && !allowPoorOverride && (
              <div
                data-testid="poor-quality-gate"
                className="rounded-xl border border-red-300 bg-red-50/90 p-3 text-xs text-red-900 space-y-2 dark:border-red-400/40 dark:bg-red-950/60 dark:text-red-100"
              >
                <p className="font-semibold">
                  Skin photo quality is too low for safe disease screening. Retake in bright, even light first.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" size="sm" variant="destructive" onClick={handleClearFile}>
                    Retake Clear Photo
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setAllowPoorOverride(true)}
                  >
                    Run Scan Anyway
                  </Button>
                </div>
              </div>
            )}

            <Button
              type="button"
              size="lg"
              disabled={!selectedFile || analyzing || (photoQuality.status === 'poor' && !allowPoorOverride)}
              onClick={handleAnalyze}
              className="w-full"
            >
              {analyzing ? t.analyzingTitle : t.analyzeButton}
              {!analyzing && <ArrowRight className="h-4 w-4" />}
            </Button>

            {analyzeError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs font-medium text-red-800 dark:border-red-400/35 dark:bg-red-950/60 dark:text-red-200"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                <span>{analyzeError}</span>
              </div>
            )}

            <p className="text-center text-xs text-slate-500 dark:text-slate-400">{t.scanDisclaimer}</p>
          </div>
        </Card>

        {/* Right Half (50%): Balanced Ready Guide / Loading / Risk + Grad-CAM + Precautions */}
        <div className="dash-panel flex h-full flex-col">
          {analyzing ? (
            <Card className="flex h-full min-h-[460px] flex-col items-center justify-center gap-5 text-center">
              <div className="h-24 w-24">
                <Lottie src={scanPulseAnimation} loop autoplay />
              </div>
              <div className="space-y-1.5 max-w-sm">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">{t.analyzingTitle}</h3>
                <p className="text-xs text-slate-600 dark:text-slate-300">{t.analyzingSubtitle}</p>
              </div>
            </Card>
          ) : !result || !topResult || !topDisease || !effectiveTier ? (
            <Card className="flex h-full min-h-[460px] flex-col justify-between gap-6">
              <div className="flex flex-col items-center text-center pt-4 space-y-3">
                <div className="flex h-20 w-20 items-center justify-center rounded-2xl border border-teal-700/15 bg-teal-50/90 p-2 shadow-inner dark:border-white/15 dark:bg-transparent dark:bg-gradient-to-br dark:from-white/10 dark:to-teal-500/15">
                  <Lottie src={scanPulseAnimation} loop autoplay className="h-16 w-16" />
                </div>
                <div className="space-y-1.5 max-w-md">
                  <h3 className="text-lg font-bold text-slate-900 dark:text-white">{t.emptyResultsTitle}</h3>
                  <p className="text-sm text-slate-600 dark:text-slate-300">{t.emptyResultsBody}</p>
                </div>
              </div>

              {/* Balanced 3-Step Visual Guide filling the right half cleanly */}
              <div className="grid grid-cols-1 gap-3">
                <div className="flex items-start gap-3 rounded-2xl border border-teal-900/10 bg-white/75 p-3.5 dark:border-white/12 dark:bg-transparent dark:bg-gradient-to-r dark:from-white/8 dark:to-white/3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700 dark:bg-teal-500/20 dark:text-teal-300">
                    <Camera className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">1. {t.cropGuideLabel}</p>
                    <p className="text-xs text-slate-600 dark:text-slate-300">{t.cropGuideHint}</p>
                  </div>
                </div>

                <div className="flex items-start gap-3 rounded-2xl border border-teal-900/10 bg-white/75 p-3.5 dark:border-white/12 dark:bg-transparent dark:bg-gradient-to-r dark:from-white/8 dark:to-white/3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-600 dark:bg-red-500/20 dark:text-red-300">
                    <ShieldAlert className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">2. {t.redFlagHeading}</p>
                    <p className="text-xs text-slate-600 dark:text-slate-300">{t.redFlagSubheading}</p>
                  </div>
                </div>

                <div className="flex items-start gap-3 rounded-2xl border border-teal-900/10 bg-white/75 p-3.5 dark:border-white/12 dark:bg-transparent dark:bg-gradient-to-r dark:from-white/8 dark:to-white/3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                    <ShieldCheck className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">3. {t.gradCamTitle}</p>
                    <p className="text-xs text-slate-600 dark:text-slate-300">{t.gradCamSubtitle}</p>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap justify-center gap-2.5 border-t border-teal-900/10 pt-4 dark:border-white/12">
                <Button type="button" variant="secondary" size="sm" onClick={onOpenHistory}>
                  <History className="h-4 w-4" />
                  {t.viewHistory}
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={() => onOpenDoctors()}>
                  <Stethoscope className="h-4 w-4" />
                  {t.findDoctors}
                </Button>
              </div>
            </Card>
          ) : (
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ type: 'spring', stiffness: 260, damping: 26 }}
              className="flex h-full flex-col space-y-4"
            >
              {/* Print-only patient header */}
              <div className="hidden print:block border-b border-slate-300 pb-3 mb-4">
                <h1 className="text-xl font-bold text-slate-900">{t.printTitle}</h1>
                <p className="text-sm text-slate-700 mt-1">
                  <strong>{t.printPatientLabel}:</strong> {user.displayName} ({user.email})
                </p>
                <p className="text-sm text-slate-700">
                  <strong>{t.printDateLabel}:</strong> {scannedAtLabel}
                </p>
                <p className="text-sm text-slate-700">
                  <strong>{t.printRedFlagsLabel}:</strong>{' '}
                  {capturedRedFlags.length > 0
                    ? capturedRedFlags.join(', ')
                    : t.printNoneLabel}
                </p>
                {capturedSpot && (
                  <p className="text-sm text-slate-700">
                    <strong>Body Spot:</strong> {capturedSpot}
                  </p>
                )}
                {capturedTriggers.length > 0 && (
                  <p className="text-sm text-slate-700">
                    <strong>Noted Triggers:</strong> {capturedTriggers.join(', ')}
                  </p>
                )}
              </div>

              {/* 3-Tier Color-Coded Risk Banner */}
              <div
                role="status"
                aria-live="polite"
                className={`rounded-2xl border p-4 shadow-md backdrop-blur-xl ${
                  effectiveTier === 'high'
                    ? 'border-red-300 bg-red-50 text-red-950 dark:border-red-400/45 dark:bg-transparent dark:bg-gradient-to-br dark:from-red-950/90 dark:to-red-900/65 dark:text-red-50'
                    : effectiveTier === 'moderate'
                      ? 'border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-400/45 dark:bg-transparent dark:bg-gradient-to-br dark:from-amber-950/90 dark:to-amber-900/60 dark:text-amber-50'
                      : 'border-emerald-300 bg-emerald-50 text-teal-950 dark:border-emerald-400/45 dark:bg-transparent dark:bg-gradient-to-br dark:from-emerald-950/90 dark:to-teal-900/65 dark:text-emerald-50'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div
                      className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                        effectiveTier === 'high'
                          ? 'bg-red-600 text-white'
                          : effectiveTier === 'moderate'
                            ? 'bg-amber-500 text-white dark:text-slate-950'
                            : 'bg-teal-700 text-white dark:bg-teal-500 dark:text-slate-950'
                      }`}
                    >
                      {effectiveTier === 'high' ? (
                        <AlertOctagon className="h-5 w-5" />
                      ) : effectiveTier === 'moderate' ? (
                        <AlertTriangle className="h-5 w-5" />
                      ) : (
                        <CheckCircle2 className="h-5 w-5" />
                      )}
                    </div>
                    <div className="space-y-1">
                      <h3 className="text-base font-bold">
                        {result.risk.oodUncertain
                          ? result.risk.label
                          : effectiveTier === 'high'
                            ? t.riskHighTitle
                            : effectiveTier === 'moderate'
                              ? t.riskModerateTitle
                              : t.riskLowTitle}
                      </h3>
                      <p className="text-xs leading-relaxed opacity-90">
                        {result.risk.oodUncertain && result.risk.oodReason
                          ? result.risk.oodReason
                          : effectiveTier === 'high'
                            ? t.riskHighSub
                            : effectiveTier === 'moderate'
                              ? t.riskModerateSub
                              : t.riskLowSub}
                      </p>
                      <p className="inline-block rounded-lg border border-current/20 bg-black/10 px-2 py-0.5 font-mono text-[11px] font-semibold">
                        {getUrgencyWindowLabel(effectiveTier)}
                      </p>
                      {result.risk.oodUncertain && (
                        <p
                          data-testid="ood-uncertain-banner"
                          className="mt-1.5 rounded-lg border border-amber-400/50 bg-amber-500/20 px-2.5 py-1.5 text-xs font-semibold text-amber-950 dark:text-amber-100"
                        >
                          Abstention Active: Do not rely on individual percentage scores below — retake a crisp skin spot photo or consult a dermatologist.
                        </p>
                      )}
                      {capturedRedFlags.length > 0 && (
                        <p className="mt-1.5 rounded-lg bg-red-100 px-2.5 py-1 text-xs font-semibold text-red-900 dark:bg-red-500/25 dark:border dark:border-red-400/35 dark:text-red-100">
                          {t.riskEscalatedByRedFlags} ({capturedRedFlags.join(' · ')})
                        </p>
                      )}
                      {effectiveTier === 'low' && (
                        <p className="mt-1.5 text-xs font-medium text-teal-900/90 dark:text-teal-200">
                          {t.bccReminder}
                        </p>
                      )}
                    </div>
                  </div>

                  {effectiveTier === 'high' && (
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      onClick={() => onOpenDoctors()}
                      className="no-print shrink-0"
                    >
                      <Stethoscope className="h-4 w-4" />
                      {t.findBestDermCta}
                    </Button>
                  )}
                </div>
              </div>

              {/* Top Condition Headline + Animated Confidence Ring + Grad-CAM + Scores + Precautions */}
              <Card className="flex-1 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3.5">
                    <RiskConfidenceRing score={topResult.score} tier={effectiveTier} />
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wider text-teal-700 dark:text-teal-300">
                        {t.topMatchLabel}
                      </p>
                      <h3 className="mt-0.5 text-xl font-bold text-slate-900 dark:text-white">{topDisease.name}</h3>
                      {topDisease.name !== topResult.name && (
                        <p className="text-xs text-slate-500 dark:text-slate-300">{topResult.name}</p>
                      )}
                    </div>
                  </div>

                  <div className="no-print flex flex-wrap items-center gap-2">
                    {savingVault && <Badge variant="neutral">{t.savingToVault}</Badge>}
                    {savedNotice && !savingVault && (
                      <Badge variant="low">{t.savedToVaultBadge}</Badge>
                    )}
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => window.print()}
                    >
                      <Printer className="h-4 w-4" />
                      {t.printSummary}
                    </Button>
                  </div>
                </div>

                {/* Interactive Grad-CAM Compare */}
                <GradCamCompare
                  shownSrc={result.shown}
                  heatSrc={result.heat}
                  lang={lang}
                />

                {/* Top-3 / All-9 Scores Breakdown */}
                <div className="space-y-2.5 pt-1">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-white">{t.scoresTitle}</h4>
                    {result.results.length > 3 && (
                      <button
                        type="button"
                        onClick={() => setShowAllScores((v) => !v)}
                        className="no-print inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:underline dark:text-teal-300 dark:hover:text-white cursor-pointer"
                      >
                        {showAllScores ? t.showTop3Scores : t.showAllScores}
                        {showAllScores ? (
                          <ChevronUp className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                      </button>
                    )}
                  </div>

                  <div className="space-y-2">
                    {displayedScores.map((item, idx) => {
                      const pct = Math.round(item.score * 1000) / 10
                      const translatedName = getDiseaseTranslation(lang, item.name).name
                      return (
                        <div key={item.name} className="space-y-1">
                          <div className="flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-300">
                            <span className={idx === 0 ? 'font-bold text-slate-900 dark:text-white' : ''}>
                              {translatedName}
                            </span>
                            <span className="tabular-nums font-semibold text-slate-900 dark:text-white">
                              {pct.toFixed(1)}%
                            </span>
                          </div>
                          <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-white/10">
                            <div
                              style={{ width: `${Math.min(100, Math.max(2, pct))}%` }}
                              className={`h-full rounded-full transition-all duration-500 ${
                                idx === 0
                                  ? 'bg-gradient-to-r from-teal-700 to-emerald-500 dark:from-teal-400 dark:to-emerald-300'
                                  : 'bg-teal-500/55 dark:bg-teal-500/60'
                              }`}
                            />
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>

                {/* Translated Clinical Description & Precautions */}
                <div className="grid grid-cols-1 gap-4 border-t border-slate-200 pt-4 sm:grid-cols-2 dark:border-white/12">
                  <div className="space-y-1.5">
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-white">{t.aboutCondition}</h4>
                    <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300 sm:text-sm">
                      {topDisease.info || topResult.info}
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-white">{t.precautionsTitle}</h4>
                    <ul className="list-disc space-y-1.5 pl-4 text-xs text-slate-700 dark:text-slate-300 sm:text-sm">
                      {(topDisease.precautions.length > 0
                        ? topDisease.precautions
                        : topResult.precautions
                      ).map((step) => (
                        <li key={step}>{step}</li>
                      ))}
                    </ul>
                    <p className="text-xs font-medium text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 dark:text-amber-200 dark:bg-amber-950/55 dark:border-amber-400/30">
                      {t.precautionsWarning}
                    </p>
                  </div>
                </div>

                <p className="hidden print:block pt-3 border-t border-slate-200 text-xs text-slate-500">
                  {t.printGeneratedBy}
                </p>
              </Card>
            </motion.div>
          )}
        </div>
      </div>
    </div>
  )
}
