import * as React from 'react'
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  ClipboardPlus,
  Columns2,
  Download,
  ExternalLink,
  FileText,
  History,
  Layers,
  Link2,
  Pill,
  Plus,
  Printer,
  Search,
  ShieldCheck,
  Stethoscope,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react'
import {
  RecheckAutoScheduler,
  type RecheckMode,
} from '@/components/calendar/RecheckAutoScheduler'
import { Badge, Button, Card, Input, Textarea } from '@/components/ui/primitives'
import { getDiseaseTranslation, TRANSLATIONS } from '@/data/translations'
import {
  buildAppointmentEventFromPrescription,
  buildGoogleCalendarUrl,
  downloadCalendarIcs,
} from '@/lib/calendar'
import {
  removePrescription,
  removeScan,
  savePrescription,
  updatePrescriptionMeta,
} from '@/lib/vaultStore'
import type {
  AppUser,
  LangCode,
  MedicationEntry,
  PrescriptionOutcome,
  PrescriptionRecord,
  RiskTier,
  ScanRecord,
} from '@/types/app'

export interface HistoryVaultPageProps {
  user: AppUser
  lang: LangCode
  scans: ScanRecord[]
  prescriptions: PrescriptionRecord[]
  onScanDeleted: (id: string) => void
  onPrescriptionSaved: (rx: PrescriptionRecord) => void
  onPrescriptionUpdated: (rx: PrescriptionRecord) => void
  onPrescriptionDeleted: (id: string) => void
  initialCompareOpen?: boolean
  onBackDashboard?: () => void
  onOpenDoctors?: () => void
}

type VaultTab = 'scans' | 'prescriptions'
type RiskFilter = 'all' | RiskTier

function createEmptyMedication(): MedicationEntry {
  return {
    name: '',
    dosage: '',
    frequency: '',
    duration: '',
    instructions: '',
  }
}

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10)
}

const ABCDE_CHECKS = [
  { id: 'A', label: 'A · Asymmetry changed' },
  { id: 'B', label: 'B · Border became uneven / notched' },
  { id: 'C', label: 'C · Color darkened or multi-shade' },
  { id: 'D', label: 'D · Diameter expanded (> 6 mm)' },
  { id: 'E', label: 'E · Evolving (bleeding, itching, crusting)' },
] as const

export function HistoryVaultPage({
  user,
  lang,
  scans,
  prescriptions,
  onScanDeleted,
  onPrescriptionSaved,
  onPrescriptionUpdated,
  onPrescriptionDeleted,
  initialCompareOpen = false,
  onBackDashboard,
  onOpenDoctors,
}: HistoryVaultPageProps) {
  const t = TRANSLATIONS[lang].ui

  const [activeTab, setActiveTab] = React.useState<VaultTab>('scans')
  const [scanQuery, setScanQuery] = React.useState('')
  const [riskFilter, setRiskFilter] = React.useState<RiskFilter>('all')
  const [showCompare, setShowCompare] = React.useState(
    () => initialCompareOpen && scans.length >= 2,
  )
  const [compareBeforeId, setCompareBeforeId] = React.useState('')
  const [compareAfterId, setCompareAfterId] = React.useState('')

  const [rxQuery, setRxQuery] = React.useState('')
  const [showRxForm, setShowRxForm] = React.useState(false)
  const [doctorName, setDoctorName] = React.useState('')
  const [clinicName, setClinicName] = React.useState('')
  const [visitDate, setVisitDate] = React.useState(todayIsoDate)
  const [condition, setCondition] = React.useState('')
  const [followUpDate, setFollowUpDate] = React.useState('')
  const [followUpTime, setFollowUpTime] = React.useState('10:00')
  const [reminderMinutes, setReminderMinutes] = React.useState(1440)
  const [recheckMode, setRecheckMode] = React.useState<RecheckMode>('offset')
  const [reportFileName, setReportFileName] = React.useState('')
  const [reportPreviewUrl, setReportPreviewUrl] = React.useState('')
  const [lastSavedApptRx, setLastSavedApptRx] = React.useState<PrescriptionRecord | null>(null)
  const [notes, setNotes] = React.useState('')
  const [linkedScanId, setLinkedScanId] = React.useState('')
  const [medications, setMedications] = React.useState<MedicationEntry[]>([
    createEmptyMedication(),
  ])
  const [rxError, setRxError] = React.useState('')
  const [savingRx, setSavingRx] = React.useState(false)
  const [updatingRxId, setUpdatingRxId] = React.useState<string | null>(null)
  const [deletingId, setDeletingId] = React.useState<string | null>(null)
  const [compareViewMode, setCompareViewMode] = React.useState<'side' | 'overlay' | 'blink'>('side')
  const [compareBlendPct, setCompareBlendPct] = React.useState(50)
  const [blinkShowAfter, setBlinkShowAfter] = React.useState(true)
  const [abcdeChecked, setAbcdeChecked] = React.useState<string[]>([])
  const [showVisitBrief, setShowVisitBrief] = React.useState(false)
  const [briefDateLabel] = React.useState(() => new Date().toLocaleDateString())

  React.useEffect(() => {
    if (!showCompare || compareViewMode !== 'blink') return
    const timer = window.setInterval(() => {
      setBlinkShowAfter((prev) => !prev)
    }, 900)
    return () => window.clearInterval(timer)
  }, [showCompare, compareViewMode])

  const toggleAbcdeFlag = (id: string) => {
    setAbcdeChecked((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    )
  }

  const filteredScans = React.useMemo(() => {
    const q = scanQuery.trim().toLowerCase()
    return scans.filter((s) => {
      if (riskFilter !== 'all' && s.riskTier !== riskFilter) return false
      if (!q) return true
      const translatedName = getDiseaseTranslation(lang, s.topClass).name.toLowerCase()
      return (
        s.topClass.toLowerCase().includes(q) ||
        translatedName.includes(q) ||
        (s.spotLabel || '').toLowerCase().includes(q) ||
        (s.triggers || []).some((tr) => tr.toLowerCase().includes(q)) ||
        s.redFlags.some((f) => f.toLowerCase().includes(q)) ||
        (s.notes || '').toLowerCase().includes(q)
      )
    })
  }, [scans, riskFilter, scanQuery, lang])

  const compareBeforeScan =
    scans.find((s) => s.id === compareBeforeId) ||
    (scans.length > 1 ? scans[scans.length - 1] : undefined)
  const compareAfterScan =
    scans.find((s) => s.id === compareAfterId) || scans[0]

  const filteredPrescriptions = React.useMemo(() => {
    const q = rxQuery.trim().toLowerCase()
    if (!q) return prescriptions
    return prescriptions.filter((rx) => {
      const medMatch = rx.medications.some(
        (m) =>
          m.name.toLowerCase().includes(q) ||
          m.dosage.toLowerCase().includes(q) ||
          (m.instructions || '').toLowerCase().includes(q),
      )
      return (
        medMatch ||
        rx.doctorName.toLowerCase().includes(q) ||
        (rx.clinicName || '').toLowerCase().includes(q) ||
        (rx.condition || '').toLowerCase().includes(q) ||
        rx.visitDate.toLowerCase().includes(q)
      )
    })
  }, [prescriptions, rxQuery])

  const handleAttachPrescriptionFromScan = (scan: ScanRecord) => {
    const translated = getDiseaseTranslation(lang, scan.topClass).name
    setActiveTab('prescriptions')
    setShowRxForm(true)
    setLinkedScanId(scan.id)
    setCondition(translated === scan.topClass ? scan.topClass : `${translated} (${scan.topClass})`)
    setVisitDate(scan.createdAt.slice(0, 10) || todayIsoDate())
    setRxError('')
  }

  const handleDeleteScan = async (id: string) => {
    setDeletingId(id)
    try {
      await removeScan(user, id)
      onScanDeleted(id)
    } finally {
      setDeletingId(null)
    }
  }

  const handleDeletePrescription = async (id: string) => {
    setDeletingId(id)
    try {
      await removePrescription(user, id)
      onPrescriptionDeleted(id)
    } finally {
      setDeletingId(null)
    }
  }

  const updateMedication = (index: number, field: keyof MedicationEntry, value: string) => {
    setMedications((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, [field]: value } : item)),
    )
  }

  const removeMedicationRow = (index: number) => {
    setMedications((prev) => (prev.length <= 1 ? prev : prev.filter((_, idx) => idx !== index)))
  }

  const handleReportFileSelect = (file: File | null) => {
    if (reportPreviewUrl) {
      URL.revokeObjectURL(reportPreviewUrl)
    }
    if (!file) {
      setReportFileName('')
      setReportPreviewUrl('')
      return
    }
    setReportFileName(file.name)
    if (file.type.startsWith('image/')) {
      setReportPreviewUrl(URL.createObjectURL(file))
    } else {
      setReportPreviewUrl('')
    }
    setRxError('')
  }

  const resetForm = () => {
    if (reportPreviewUrl) {
      URL.revokeObjectURL(reportPreviewUrl)
    }
    setDoctorName('')
    setClinicName('')
    setVisitDate(todayIsoDate())
    setCondition('')
    setFollowUpDate('')
    setFollowUpTime('10:00')
    setReminderMinutes(1440)
    setRecheckMode('offset')
    setReportFileName('')
    setReportPreviewUrl('')
    setNotes('')
    setLinkedScanId('')
    setMedications([createEmptyMedication()])
    setRxError('')
    setShowRxForm(false)
  }

  const handleSetOutcome = async (rx: PrescriptionRecord, nextOutcome: PrescriptionOutcome) => {
    setUpdatingRxId(rx.id)
    try {
      const updated = await updatePrescriptionMeta(user, rx.id, { outcome: nextOutcome })
      if (updated) {
        onPrescriptionUpdated(updated)
      }
    } finally {
      setUpdatingRxId(null)
    }
  }

  const handleSavePrescription = async (e: React.FormEvent) => {
    e.preventDefault()
    const cleanDoctor = doctorName.trim().slice(0, 120)
    const cleanDate = visitDate.trim().slice(0, 40)
    const cleanMeds: MedicationEntry[] = medications
      .filter((m) => m.name.trim().length > 0)
      .slice(0, 20)
      .map((m) => {
        const entry: MedicationEntry = {
          name: m.name.trim().slice(0, 120),
          dosage: m.dosage.trim().slice(0, 80),
          frequency: m.frequency.trim().slice(0, 80),
          duration: m.duration.trim().slice(0, 80),
        }
        const inst = (m.instructions || '').trim().slice(0, 240)
        if (inst) entry.instructions = inst
        return entry
      })

    if (!cleanDoctor || !cleanDate || cleanMeds.length === 0) {
      setRxError(t.rxValidationError)
      return
    }

    if (reportFileName && recheckMode !== 'none' && !followUpDate.trim()) {
      setRxError(
        'Hospital report attached — please select after how many weeks/months (or exact date & time) they scheduled your recheck-up, or choose "No Recheck-Up Needed".',
      )
      return
    }

    setSavingRx(true)
    setRxError('')

    try {
      const cleanClinic = clinicName.trim().slice(0, 150)
      const cleanCondition = condition.trim().slice(0, 120)
      const cleanFollowUp = followUpDate.trim().slice(0, 40)
      const cleanFollowUpTime = followUpTime.trim().slice(0, 20)
      const reportTag = reportFileName ? `[Hospital Report: ${reportFileName}] ` : ''
      const cleanNotes = `${reportTag}${notes.trim()}`.trim().slice(0, 2000)
      const cleanScanId = linkedScanId.trim().slice(0, 120)

      const payload: Omit<PrescriptionRecord, 'id' | 'uid' | 'createdAt'> = {
        doctorName: cleanDoctor,
        visitDate: cleanDate,
        medications: cleanMeds,
        outcome: 'ongoing',
        ...(cleanClinic ? { clinicName: cleanClinic } : {}),
        ...(cleanCondition ? { condition: cleanCondition } : {}),
        ...(cleanFollowUp
          ? {
              followUpDate: cleanFollowUp,
              followUpTime: cleanFollowUpTime || '10:00',
              reminderMinutes,
            }
          : {}),
        ...(cleanNotes ? { notes: cleanNotes } : {}),
        ...(cleanScanId ? { scanId: cleanScanId } : {}),
      }

      const saved = await savePrescription(user, payload)
      onPrescriptionSaved(saved)
      setLastSavedApptRx(saved.followUpDate ? saved : null)
      resetForm()
    } catch (err) {
      setRxError(err instanceof Error ? err.message : t.rxValidationError)
    } finally {
      setSavingRx(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* Header + Sub-tabs */}
      <Card className="no-print space-y-4">
        <div className="space-y-1">
          {onBackDashboard && (
            <div className="pb-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="back-to-dashboard-btn"
                onClick={onBackDashboard}
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Back to Main Dashboard</span>
              </Button>
            </div>
          )}
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">{t.historyPageTitle}</h2>
          <p className="text-sm text-slate-600 dark:text-slate-300">{t.historyPageSubtitle}</p>
        </div>

        <div
          role="tablist"
          aria-label={t.historyPageTitle}
          className="inline-flex flex-wrap gap-1.5 rounded-2xl bg-slate-100 p-1.5 border border-slate-200 dark:bg-white/8 dark:border-white/15"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'scans'}
            onClick={() => setActiveTab('scans')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors cursor-pointer ${
              activeTab === 'scans'
                ? 'bg-gradient-to-r from-teal-700 to-emerald-600 text-white shadow-sm dark:from-teal-600 dark:to-emerald-600'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
            }`}
          >
            <History className="h-4 w-4" />
            <span>{t.tabScans}</span>
            <Badge variant="neutral">{scans.length}</Badge>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'prescriptions'}
            onClick={() => setActiveTab('prescriptions')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors cursor-pointer ${
              activeTab === 'prescriptions'
                ? 'bg-gradient-to-r from-teal-700 to-emerald-600 text-white shadow-sm dark:from-teal-600 dark:to-emerald-600'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
            }`}
          >
            <FileText className="h-4 w-4" />
            <span>{t.tabPrescriptions}</span>
            <Badge variant="default">{prescriptions.length}</Badge>
          </button>

          {(scans.length > 0 || prescriptions.length > 0) && (
            <button
              type="button"
              data-testid="doctor-visit-brief-btn"
              onClick={() => setShowVisitBrief((v) => !v)}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors cursor-pointer ${
                showVisitBrief
                  ? 'bg-teal-700 text-white shadow-sm dark:bg-teal-600'
                  : 'text-slate-700 hover:bg-white/80 dark:text-slate-200 dark:hover:bg-white/10'
              }`}
            >
              <Printer className="h-4 w-4" />
              <span>{showVisitBrief ? 'Hide Visit Brief' : 'Doctor Visit Brief (SOAP)'}</span>
            </button>
          )}
        </div>
      </Card>

      {/* Skin Triage Clinical SOAP Visit Brief (Print / PDF Ready) */}
      {showVisitBrief && (scans.length > 0 || prescriptions.length > 0) && (
        <Card
          data-testid="doctor-visit-brief-sheet"
          className="space-y-4 border border-teal-500/35 bg-white dark:bg-[#071112]"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3 dark:border-white/12">
            <div>
              <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-teal-700 dark:text-teal-300">
                Skin Triage Handoff Sheet · Educational Aid Only
              </p>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Dermatologist Consultation Brief (SOAP Summary)
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Patient: {user.displayName || 'Patient'} · Generated {briefDateLabel} · Bring or print for your dermatology exam.
              </p>
            </div>
            <div className="no-print flex items-center gap-2">
              <Button type="button" size="sm" onClick={() => window.print()}>
                <Printer className="h-4 w-4" />
                Print / Save PDF
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={() => setShowVisitBrief(false)}>
                Close
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 text-xs">
            <div className="space-y-2 rounded-xl border border-slate-200 p-3 dark:border-white/12">
              <p className="font-bold uppercase tracking-wider text-teal-700 dark:text-teal-300">
                S · Subjective Skin Timeline &amp; Red Flags
              </p>
              <p className="text-slate-700 dark:text-slate-200">
                <strong>Recorded Skin Spots:</strong>{' '}
                {Array.from(new Set(scans.map((s) => s.spotLabel).filter(Boolean))).join(', ') || 'Not specified'}
              </p>
              <p className="text-slate-700 dark:text-slate-200">
                <strong>Skin Flare Triggers:</strong>{' '}
                {Array.from(new Set(scans.flatMap((s) => s.triggers || []))).join(', ') || 'None noted'}
              </p>
              <p className="text-slate-700 dark:text-slate-200">
                <strong>Skin Red Flags Noted:</strong>{' '}
                {Array.from(new Set(scans.flatMap((s) => s.redFlags || []))).join(', ') || 'None checked'}
              </p>
              {abcdeChecked.length > 0 && (
                <p className="font-semibold text-red-700 dark:text-red-300">
                  <strong>Patient ABCDE Spot Changes Flagged:</strong>{' '}
                  {ABCDE_CHECKS.filter((c) => abcdeChecked.includes(c.id))
                    .map((c) => c.label)
                    .join(' · ')}
                </p>
              )}
            </div>

            <div className="space-y-2 rounded-xl border border-slate-200 p-3 dark:border-white/12">
              <p className="font-bold uppercase tracking-wider text-teal-700 dark:text-teal-300">
                O · Recent AI Skin Scan Logs &amp; Topicals Tried
              </p>
              {scans.slice(0, 3).map((s) => (
                <div key={s.id} className="flex items-center justify-between gap-2 border-b border-slate-200/60 pb-1 last:border-0 dark:border-white/10">
                  <span className="font-medium text-slate-900 dark:text-white">
                    {new Date(s.createdAt).toLocaleDateString()} · {getDiseaseTranslation(lang, s.topClass).name}
                    {s.spotLabel ? ` (${s.spotLabel})` : ''}
                  </span>
                  <Badge variant={s.riskTier}>
                    {s.riskTier.toUpperCase()} · {(s.confidence * 100).toFixed(0)}%
                  </Badge>
                </div>
              ))}
              {prescriptions.slice(0, 3).map((rx) => (
                <p key={rx.id} className="text-slate-700 dark:text-slate-200">
                  <strong>Rx ({rx.doctorName}):</strong>{' '}
                  {rx.medications.map((m) => m.name).join(', ')}{' '}
                  <span className={rx.outcome === 'irritated' ? 'font-semibold text-red-600 dark:text-red-300' : 'text-teal-700 dark:text-teal-300'}>
                    [{rx.outcome || 'ongoing'}]
                  </span>
                </p>
              ))}
            </div>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Pre-Visit Dermatology Tip: Avoid heavy makeup, tinted creams, or nail polish on affected areas before your Total Body Skin Exam.
          </p>
        </Card>
      )}

      {activeTab === 'scans' ? (
        <div className="space-y-4">
          {/* Scan Search & Risk Filters */}
          <Card className="no-print flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                value={scanQuery}
                onChange={(e) => setScanQuery(e.target.value)}
                placeholder={t.searchScansPlaceholder}
                className="pl-9"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Risk tier filter">
              {(
                [
                  { id: 'all', label: t.filterRiskAll },
                  { id: 'high', label: t.filterRiskHigh },
                  { id: 'moderate', label: t.filterRiskModerate },
                  { id: 'low', label: t.filterRiskLow },
                ] as const
              ).map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setRiskFilter(chip.id)}
                  className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    riskFilter === chip.id
                      ? 'bg-gradient-to-r from-teal-700 to-emerald-600 text-white dark:from-teal-500 dark:to-emerald-500'
                      : 'border border-slate-200 bg-white text-slate-700 hover:bg-teal-50 dark:border-white/15 dark:bg-white/8 dark:text-slate-200 dark:hover:bg-white/15'
                  }`}
                >
                  {chip.label}
                </button>
              ))}
              {scans.length >= 2 && (
                <Button
                  type="button"
                  size="sm"
                  variant={showCompare ? 'default' : 'secondary'}
                  onClick={() => setShowCompare((v) => !v)}
                >
                  <Columns2 className="h-3.5 w-3.5" />
                  <span>{showCompare ? 'Hide Flare Compare' : 'Compare 2 Scans'}</span>
                </Button>
              )}
            </div>
          </Card>

          {/* Same-Spot Flare Compare Panel (Solves Disappearing Rash Paradox) */}
          {showCompare && scans.length >= 2 && compareBeforeScan && compareAfterScan && (
            <Card className="space-y-4 border border-teal-500/35">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Same-Spot Flare Timeline Comparison
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Compare earlier baseline vs follow-up skin spot photos with overlay blending or blink alignment.
                  </p>
                </div>

                <div className="no-print flex flex-wrap gap-1.5" role="group" aria-label="Comparison view mode">
                  {(
                    [
                      { id: 'side', label: 'Side-by-Side' },
                      { id: 'overlay', label: 'Opacity Blend Slider' },
                      { id: 'blink', label: 'Blink Compare (0.9s)' },
                    ] as const
                  ).map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      data-testid={`compare-mode-${mode.id}`}
                      onClick={() => setCompareViewMode(mode.id)}
                      className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                        compareViewMode === mode.id
                          ? 'bg-teal-700 text-white shadow-xs dark:bg-teal-600'
                          : 'border border-slate-200 bg-white text-slate-700 hover:bg-teal-50 dark:border-white/15 dark:bg-white/8 dark:text-slate-200'
                      }`}
                    >
                      <Layers className="h-3 w-3" />
                      <span>{mode.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {(compareViewMode === 'overlay' || compareViewMode === 'blink') && (
                <div className="rounded-2xl border border-teal-500/25 bg-slate-950/90 p-4 space-y-3 text-white">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-teal-300">
                      {compareViewMode === 'blink'
                        ? blinkShowAfter
                          ? `Showing: Latest Follow-Up (${new Date(compareAfterScan.createdAt).toLocaleDateString()})`
                          : `Showing: Earlier Baseline (${new Date(compareBeforeScan.createdAt).toLocaleDateString()})`
                        : `Overlay Blend: ${compareBlendPct}% Latest Follow-Up`}
                    </span>
                    <span className="font-mono text-[11px] text-slate-300">
                      Spot: {compareAfterScan.spotLabel || compareBeforeScan.spotLabel || 'Skin Spot'}
                    </span>
                  </div>
                  <div className="relative mx-auto h-64 w-64 overflow-hidden rounded-xl border border-white/20 bg-black">
                    {(compareBeforeScan.imageUrl || compareBeforeScan.thumbnail) && (
                      <img
                        src={compareBeforeScan.imageUrl || compareBeforeScan.thumbnail}
                        alt="Baseline skin scan"
                        className="absolute inset-0 h-full w-full object-contain"
                      />
                    )}
                    {(compareAfterScan.imageUrl || compareAfterScan.thumbnail) && (
                      <img
                        src={compareAfterScan.imageUrl || compareAfterScan.thumbnail}
                        alt="Latest follow-up skin scan"
                        style={{
                          opacity:
                            compareViewMode === 'blink'
                              ? blinkShowAfter
                                ? 1
                                : 0
                              : compareBlendPct / 100,
                        }}
                        className="absolute inset-0 h-full w-full object-contain transition-opacity duration-200"
                      />
                    )}
                  </div>
                  {compareViewMode === 'overlay' && (
                    <div className="mx-auto max-w-xs space-y-1">
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={compareBlendPct}
                        aria-label="Blend between earlier and latest scan"
                        onChange={(e) => setCompareBlendPct(Number(e.target.value))}
                        className="w-full accent-teal-400 cursor-pointer"
                      />
                      <div className="flex justify-between text-[11px] text-slate-300">
                        <span>Earlier Baseline</span>
                        <span>50/50</span>
                        <span>Latest Follow-Up</span>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {[
                  {
                    roleLabel: 'Earlier Baseline',
                    scan: compareBeforeScan,
                    val: compareBeforeScan.id,
                    onChange: setCompareBeforeId,
                  },
                  {
                    roleLabel: 'Latest / Follow-Up',
                    scan: compareAfterScan,
                    val: compareAfterScan.id,
                    onChange: setCompareAfterId,
                  },
                ].map((col) => (
                  <div
                    key={col.roleLabel}
                    className="space-y-2.5 rounded-2xl border border-slate-200/80 bg-white/75 p-3.5 dark:border-white/12 dark:bg-white/5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-teal-700 dark:text-teal-300">
                        {col.roleLabel}
                      </span>
                      <select
                        value={col.val}
                        onChange={(e) => col.onChange(e.target.value)}
                        aria-label={`Select ${col.roleLabel}`}
                        className="max-w-[200px] rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs text-slate-800 dark:border-white/15 dark:bg-slate-950 dark:text-white"
                      >
                        {scans.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {opt.spotLabel ? `${opt.spotLabel} · ` : ''}
                            {getDiseaseTranslation(lang, opt.topClass).name} (
                            {new Date(opt.createdAt).toLocaleDateString()})
                          </option>
                        ))}
                      </select>
                    </div>

                    {(col.scan.imageUrl || col.scan.thumbnail) && (
                      <img
                        src={col.scan.imageUrl || col.scan.thumbnail}
                        alt={col.scan.topClass}
                        className="h-44 w-full rounded-xl border border-slate-200 object-contain bg-slate-950 dark:border-white/15"
                      />
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-slate-900 dark:text-white">
                        {getDiseaseTranslation(lang, col.scan.topClass).name}
                      </span>
                      <Badge variant={col.scan.riskTier}>
                        {(col.scan.confidence * 100).toFixed(0)}%
                      </Badge>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {new Date(col.scan.createdAt).toLocaleString()}
                      {col.scan.spotLabel ? ` · Spot: ${col.scan.spotLabel}` : ''}
                    </p>
                  </div>
                ))}
              </div>

              {/* Strict Skin-Only ABCDE Spot Evolution Checklist */}
              <div className="rounded-2xl border border-amber-500/30 bg-amber-500/8 p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900 dark:text-white">
                    ABCDE Skin Spot Change Check (Between These Two Scans)
                  </span>
                  <span className="text-[11px] text-slate-600 dark:text-slate-300">
                    Check any visible skin change:
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {ABCDE_CHECKS.map((item) => {
                    const active = abcdeChecked.includes(item.id)
                    return (
                      <label
                        key={item.id}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium cursor-pointer transition-colors ${
                          active
                            ? 'border-red-400 bg-red-500/20 text-red-900 dark:text-red-100'
                            : 'border-slate-200 bg-white/80 text-slate-700 dark:border-white/15 dark:bg-white/6 dark:text-slate-200'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={active}
                          onChange={() => toggleAbcdeFlag(item.id)}
                          className="h-3.5 w-3.5 accent-red-600"
                        />
                        <span>{item.label}</span>
                      </label>
                    )
                  })}
                </div>
                {abcdeChecked.length > 0 && (
                  <div
                    data-testid="abcde-evolution-flag"
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-400/45 bg-red-950/60 px-3 py-2 text-xs text-red-100"
                  >
                    <span className="font-semibold">
                      Skin Spot Evolution Flagged ({abcdeChecked.join(', ')}) — Recommended to schedule an in-person dermatologist check.
                    </span>
                    {onOpenDoctors && (
                      <Button type="button" size="sm" variant="destructive" onClick={onOpenDoctors}>
                        <Stethoscope className="h-3.5 w-3.5" />
                        Find Dermatologist
                      </Button>
                    )}
                  </div>
                )}
              </div>
            </Card>
          )}

          {filteredScans.length === 0 ? (
            <Card className="py-12 text-center space-y-2">
              <History className="mx-auto h-9 w-9 text-teal-700/60 dark:text-teal-300/70" />
              <h3 className="text-base font-bold text-slate-900 dark:text-white">{t.noScansTitle}</h3>
              <p className="text-sm text-slate-600 dark:text-slate-300 max-w-md mx-auto">{t.noScansBody}</p>
            </Card>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {filteredScans.map((scan) => {
                const translated = getDiseaseTranslation(lang, scan.topClass)
                const riskText =
                  scan.riskTier === 'high'
                    ? t.filterRiskHigh
                    : scan.riskTier === 'moderate'
                      ? t.filterRiskModerate
                      : t.filterRiskLow

                return (
                  <Card key={scan.id} className="flex flex-col justify-between gap-4">
                    <div className="flex items-start gap-3.5">
                      {(scan.imageUrl || scan.thumbnail) ? (
                        <div className="flex shrink-0 flex-col items-center gap-1.5">
                          <img
                            src={scan.imageUrl || scan.thumbnail}
                            alt={translated.name}
                            className="h-20 w-20 shrink-0 rounded-xl border border-slate-200 dark:border-white/18 object-cover bg-slate-950"
                          />
                          {scan.heatUrl && (
                            <a
                              href={scan.heatUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[11px] font-medium text-teal-700 underline decoration-teal-500/50 underline-offset-2 hover:text-teal-500 dark:text-teal-300"
                            >
                              Grad-CAM
                            </a>
                          )}
                        </div>
                      ) : (
                        <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-teal-50 text-teal-700 dark:border-white/15 dark:bg-teal-500/20 dark:text-teal-300">
                          <History className="h-6 w-6" />
                        </div>
                      )}

                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant={scan.riskTier}>{riskText}</Badge>
                          <span className="text-xs font-semibold tabular-nums text-slate-600 dark:text-slate-300">
                            {(scan.confidence * 100).toFixed(1)}%
                          </span>
                          {scan.spotLabel && <Badge variant="neutral">{scan.spotLabel}</Badge>}
                        </div>
                        <h3 className="text-base font-bold text-slate-900 dark:text-white truncate">
                          {translated.name}
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {new Date(scan.createdAt).toLocaleString()}
                        </p>
                        {scan.triggers && scan.triggers.length > 0 && (
                          <p className="text-[11px] font-medium text-amber-800 dark:text-amber-300">
                            Triggers: {scan.triggers.join(' · ')}
                          </p>
                        )}
                      </div>
                    </div>

                    {scan.redFlags.length > 0 && (
                      <div className="rounded-xl border border-red-200 bg-red-50/80 px-3 py-2 text-xs text-red-900 dark:border-red-400/35 dark:bg-red-950/55 dark:text-red-200">
                        <span className="font-semibold">{t.redFlagsNoted}: </span>
                        {scan.redFlags.join(' · ')}
                      </div>
                    )}

                    <div className="no-print flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-white/12">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => handleAttachPrescriptionFromScan(scan)}
                      >
                        <ClipboardPlus className="h-3.5 w-3.5" />
                        {t.attachPrescriptionBtn}
                      </Button>

                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={deletingId === scan.id}
                        onClick={() => handleDeleteScan(scan.id)}
                        className="text-red-600 hover:bg-red-50 hover:text-red-700 dark:text-red-300 dark:hover:bg-red-500/20 dark:hover:text-red-200"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        {t.deleteScanBtn}
                      </Button>
                    </div>
                  </Card>
                )
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {/* Lost-Prescription Safety Net Banner */}
          <div className="no-print rounded-2xl border border-teal-300/70 bg-emerald-50/85 p-4 flex flex-wrap items-center justify-between gap-4 backdrop-blur-xl dark:border-teal-400/35 dark:bg-transparent dark:bg-gradient-to-r dark:from-teal-950/80 dark:via-emerald-950/70 dark:to-teal-900/60">
            <div className="flex items-start gap-3 max-w-2xl">
              <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-700 text-white dark:bg-teal-500/25 dark:text-teal-200 dark:border dark:border-teal-400/30">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-teal-950 dark:text-white">{t.rxSafetyBannerTitle}</h3>
                <p className="text-xs text-teal-900/85 dark:text-slate-200 mt-0.5">{t.rxSafetyBannerBody}</p>
              </div>
            </div>

            {!showRxForm && (
              <Button type="button" onClick={() => setShowRxForm(true)}>
                <Plus className="h-4 w-4" />
                {t.addRxBtn}
              </Button>
            )}
          </div>

          {/* Just-Saved Calendar Sync Prompt */}
          {lastSavedApptRx && lastSavedApptRx.followUpDate && (() => {
            const ev = buildAppointmentEventFromPrescription(lastSavedApptRx)
            if (!ev) return null
            return (
              <Card
                data-testid="rx-saved-calendar-bar"
                className="no-print flex flex-wrap items-center justify-between gap-3 border border-emerald-400/40 bg-emerald-50/80 dark:bg-emerald-950/35"
              >
                <div className="flex items-center gap-2.5">
                  <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-700 dark:text-emerald-300" />
                  <p className="text-xs font-semibold text-emerald-950 dark:text-emerald-100">
                    Check-up saved with follow-up on {lastSavedApptRx.followUpDate}. Add it directly to your phone/Google Calendar so you never miss it:
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={buildGoogleCalendarUrl(ev)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-600"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>Add to Google Calendar</span>
                  </a>
                  <Button type="button" size="sm" variant="secondary" onClick={() => downloadCalendarIcs(ev)}>
                    <Download className="h-3.5 w-3.5" />
                    <span>Download .ics</span>
                  </Button>
                </div>
              </Card>
            )
          })()}

          {/* Add Prescription Form */}
          {showRxForm && (
            <Card className="no-print space-y-4 border border-teal-500/35">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">{t.rxFormTitle}</h3>
                <button
                  type="button"
                  onClick={resetForm}
                  aria-label={t.cancelBtn}
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/10 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <form onSubmit={handleSavePrescription} className="space-y-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      {t.rxDoctorName}
                    </label>
                    <Input
                      required
                      value={doctorName}
                      onChange={(e) => setDoctorName(e.target.value)}
                      placeholder="Dr. A. Sharma"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      {t.rxClinicName}
                    </label>
                    <Input
                      value={clinicName}
                      onChange={(e) => setClinicName(e.target.value)}
                      placeholder="City Skin Clinic"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      {t.rxVisitDate}
                    </label>
                    <Input
                      required
                      type="date"
                      value={visitDate}
                      onChange={(e) => setVisitDate(e.target.value)}
                    />
                  </div>

                  <div className="space-y-1 sm:col-span-2 lg:col-span-3">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      {t.rxCondition}
                    </label>
                    <Input
                      value={condition}
                      onChange={(e) => setCondition(e.target.value)}
                      placeholder="Atopic Dermatitis / Tinea"
                    />
                  </div>
                </div>

                {/* Hospital Report Upload + Auto-Schedule Recheck-Up Prompt */}
                <RecheckAutoScheduler
                  idPrefix="rx"
                  visitDate={visitDate}
                  followUpDate={followUpDate}
                  onFollowUpDateChange={setFollowUpDate}
                  followUpTime={followUpTime}
                  onFollowUpTimeChange={setFollowUpTime}
                  reminderMinutes={reminderMinutes}
                  onReminderMinutesChange={setReminderMinutes}
                  reportFileName={reportFileName}
                  reportPreviewUrl={reportPreviewUrl}
                  onReportFileSelect={handleReportFileSelect}
                  mode={recheckMode}
                  onModeChange={setRecheckMode}
                />

                {/* Dynamic Medications List */}
                <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50/80 p-3.5 dark:border-white/15 dark:bg-white/6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <Pill className="h-4 w-4 text-teal-700 dark:text-teal-300" />
                      {t.rxMedsHeading}
                    </h4>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        setMedications((prev) =>
                          prev.length >= 20 ? prev : [...prev, createEmptyMedication()],
                        )
                      }
                    >
                      {t.addMedicationRow}
                    </Button>
                  </div>

                  <div className="space-y-3">
                    {medications.map((med, idx) => (
                      <div
                        key={idx}
                        className="rounded-xl border border-slate-200 bg-white p-3 space-y-2.5 dark:border-white/15 dark:bg-white/6"
                      >
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                          <Input
                            value={med.name}
                            onChange={(e) => updateMedication(idx, 'name', e.target.value)}
                            placeholder={t.medName}
                            aria-label={t.medName}
                          />
                          <Input
                            value={med.dosage}
                            onChange={(e) => updateMedication(idx, 'dosage', e.target.value)}
                            placeholder={t.medDosage}
                            aria-label={t.medDosage}
                          />
                          <Input
                            value={med.frequency}
                            onChange={(e) => updateMedication(idx, 'frequency', e.target.value)}
                            placeholder={t.medFrequency}
                            aria-label={t.medFrequency}
                          />
                          <div className="flex gap-2">
                            <Input
                              value={med.duration}
                              onChange={(e) => updateMedication(idx, 'duration', e.target.value)}
                              placeholder={t.medDuration}
                              aria-label={t.medDuration}
                            />
                            {medications.length > 1 && (
                              <button
                                type="button"
                                onClick={() => removeMedicationRow(idx)}
                                aria-label="Remove medication"
                                className="rounded-xl border border-slate-200 px-2.5 text-slate-500 hover:bg-red-50 hover:text-red-600 dark:border-white/18 dark:text-slate-300 dark:hover:bg-red-500/20 dark:hover:text-red-300 cursor-pointer"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                        </div>
                        <Input
                          value={med.instructions || ''}
                          onChange={(e) => updateMedication(idx, 'instructions', e.target.value)}
                          placeholder={t.medInstructions}
                          aria-label={t.medInstructions}
                        />
                      </div>
                    ))}
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">{t.rxNotes}</label>
                  <Textarea
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder={t.rxNotes}
                  />
                </div>

                {rxError && (
                  <div
                    role="alert"
                    className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800 dark:border-red-400/35 dark:bg-red-950/60 dark:text-red-200"
                  >
                    <AlertTriangle className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                    <span>{rxError}</span>
                  </div>
                )}

                <div className="flex flex-wrap justify-end gap-2">
                  <Button type="button" variant="outline" onClick={resetForm}>
                    {t.cancelBtn}
                  </Button>
                  <Button type="submit" disabled={savingRx}>
                    {savingRx ? t.savingRx : t.saveRxBtn}
                  </Button>
                </div>
              </form>
            </Card>
          )}

          {/* Search Prescriptions */}
          <Card className="no-print">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                value={rxQuery}
                onChange={(e) => setRxQuery(e.target.value)}
                placeholder={t.searchRxPlaceholder}
                className="pl-9"
              />
            </div>
          </Card>

          {filteredPrescriptions.length === 0 ? (
            <Card className="py-12 text-center space-y-2">
              <FileText className="mx-auto h-9 w-9 text-teal-700/60 dark:text-teal-300/70" />
              <h3 className="text-base font-bold text-slate-900 dark:text-white">{t.noRxTitle}</h3>
              <p className="text-sm text-slate-600 dark:text-slate-300 max-w-md mx-auto">{t.noRxBody}</p>
            </Card>
          ) : (
            <div className="space-y-4">
              {filteredPrescriptions.map((rx) => (
                <Card key={rx.id} className="space-y-3.5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <UserCheck className="h-4 w-4 text-teal-700 dark:text-teal-300" />
                        <h3 className="text-base font-bold text-slate-900 dark:text-white">{rx.doctorName}</h3>
                        {rx.clinicName && (
                          <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                            · {rx.clinicName}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="h-3.5 w-3.5 text-slate-400" />
                          {rx.visitDate}
                        </span>
                        {rx.condition && <Badge variant="default">{rx.condition}</Badge>}
                        {rx.followUpDate && (
                          <Badge variant="moderate">
                            {t.followUpLabel}: {rx.followUpDate}
                          </Badge>
                        )}
                        {rx.scanId && (
                          <Badge variant="neutral">
                            <Link2 className="h-3 w-3" />
                            {t.linkedScanLabel}
                          </Badge>
                        )}
                      </div>
                    </div>

                    <div className="no-print flex items-center gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => window.print()}
                      >
                        <Printer className="h-3.5 w-3.5" />
                        {t.printRxBtn}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={deletingId === rx.id}
                        onClick={() => handleDeletePrescription(rx.id)}
                        className="text-red-600 hover:bg-red-50 hover:text-red-700 dark:text-red-300 dark:hover:bg-red-500/20 dark:hover:text-red-200"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        {t.deleteRxBtn}
                      </Button>
                    </div>
                  </div>

                  {/* Medications list */}
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {rx.medications.map((med, idx) => (
                      <div
                        key={`${rx.id}-med-${idx}`}
                        className="rounded-xl border border-teal-900/12 bg-white/90 p-3 space-y-1 dark:border-white/15 dark:bg-white/8"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                            <Pill className="h-3.5 w-3.5 text-teal-700 dark:text-teal-300" />
                            {med.name}
                          </span>
                          {med.dosage && <Badge variant="neutral">{med.dosage}</Badge>}
                        </div>
                        {(med.frequency || med.duration) && (
                          <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                            {[med.frequency, med.duration].filter(Boolean).join(' · ')}
                          </p>
                        )}
                        {med.instructions && (
                          <p className="text-xs text-slate-500 dark:text-slate-400">{med.instructions}</p>
                        )}
                      </div>
                    ))}
                  </div>

                  {rx.notes && (
                    <p className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-700 border border-slate-200/70 dark:bg-white/8 dark:text-slate-200 dark:border-white/15">
                      {rx.notes}
                    </p>
                  )}

                  {/* Medication Outcome Tracker + Universal Calendar Actions */}
                  <div className="no-print flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-3 dark:border-white/12">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mr-1">
                        Medication Response:
                      </span>
                      {(
                        [
                          { id: 'helped', label: 'Helped' },
                          { id: 'irritated', label: 'Irritated Skin' },
                          { id: 'ongoing', label: 'Ongoing' },
                        ] as const
                      ).map((opt) => {
                        const active = (rx.outcome || 'ongoing') === opt.id
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            disabled={updatingRxId === rx.id}
                            onClick={() => handleSetOutcome(rx, opt.id)}
                            className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                              active
                                ? opt.id === 'helped'
                                  ? 'bg-emerald-600 text-white'
                                  : opt.id === 'irritated'
                                    ? 'bg-red-600 text-white'
                                    : 'bg-teal-700 text-white'
                                : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-white/15 dark:bg-white/6 dark:text-slate-300'
                            }`}
                          >
                            {opt.label}
                          </button>
                        )
                      })}
                    </div>

                    {rx.followUpDate && (() => {
                      const ev = buildAppointmentEventFromPrescription(rx)
                      if (!ev) return null
                      return (
                        <div className="flex flex-wrap items-center gap-2">
                          <a
                            href={buildGoogleCalendarUrl(ev)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-xl border border-teal-700/25 bg-teal-50 px-2.5 py-1.5 text-xs font-semibold text-teal-800 hover:bg-teal-100 dark:border-teal-400/30 dark:bg-teal-500/15 dark:text-teal-200"
                          >
                            <ExternalLink className="h-3 w-3" />
                            <span>Google Calendar</span>
                          </a>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => downloadCalendarIcs(ev)}
                          >
                            <Download className="h-3 w-3" />
                            <span>Save .ics</span>
                          </Button>
                        </div>
                      )
                    })()}
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
