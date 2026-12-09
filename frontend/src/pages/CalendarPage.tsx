import * as React from 'react'
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  CalendarClock,
  CalendarPlus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  ExternalLink,
  Eye,
  FileText,
  FolderHeart,
  Mail,
  MapPin,
  Plus,
  Stethoscope,
  Trash2,
} from 'lucide-react'
import { HospitalReportModal } from '@/components/calendar/HospitalReportModal'
import {
  RecheckAutoScheduler,
  type RecheckMode,
} from '@/components/calendar/RecheckAutoScheduler'
import { Badge, Button, Card, Input } from '@/components/ui/primitives'
import {
  buildAppointmentEventFromPrescription,
  buildGoogleCalendarUrl,
  downloadCalendarIcs,
  getUpcomingAppointments,
} from '@/lib/calendar'
import {
  downloadReportFile,
  extractLegacyReportName,
  readReportFileAsDataUrl,
} from '@/lib/reportFile'
import {
  removePrescription,
  savePrescription,
  sendFollowUpEmailReminder,
  updatePrescriptionMeta,
} from '@/lib/vaultStore'
import type {
  AppUser,
  LangCode,
  PrescriptionOutcome,
  PrescriptionRecord,
  SavedDoctorRecord,
} from '@/types/app'

export interface CalendarPageProps {
  user: AppUser
  lang: LangCode
  prescriptions: PrescriptionRecord[]
  savedDoctors: SavedDoctorRecord[]
  onPrescriptionSaved: (rx: PrescriptionRecord) => void
  onPrescriptionUpdated: (rx: PrescriptionRecord) => void
  onPrescriptionDeleted: (id: string) => void
  onOpenDoctors: () => void
  onOpenHistory: () => void
  onBackDashboard?: () => void
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

function toIsoDate(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function getOutcomeBadgeText(outcome?: PrescriptionOutcome): string {
  if (outcome === 'helped') return 'Helped'
  if (outcome === 'irritated') return 'Irritated Skin'
  if (outcome === 'ongoing') return 'Ongoing'
  return ''
}

export function CalendarPage({
  user,
  prescriptions,
  savedDoctors,
  onPrescriptionSaved,
  onPrescriptionUpdated,
  onPrescriptionDeleted,
  onOpenDoctors,
  onOpenHistory,
  onBackDashboard,
}: CalendarPageProps) {
  const [today] = React.useState(() => new Date())
  const todayIso = toIsoDate(today)
  const [tomorrowIso] = React.useState(() => {
    const t = new Date()
    t.setDate(t.getDate() + 1)
    return toIsoDate(t)
  })

  const [viewMonth, setViewMonth] = React.useState(
    () => new Date(today.getFullYear(), today.getMonth(), 1),
  )
  const [doctorName, setDoctorName] = React.useState('')
  const [clinicName, setClinicName] = React.useState('')
  const [followUpDate, setFollowUpDate] = React.useState(tomorrowIso)
  const [followUpTime, setFollowUpTime] = React.useState('10:00')
  const [reminderMinutes, setReminderMinutes] = React.useState(60)
  const [recheckMode, setRecheckMode] = React.useState<RecheckMode>('offset')
  const [reportFileName, setReportFileName] = React.useState('')
  const [reportPreviewUrl, setReportPreviewUrl] = React.useState('')
  const [reportMime, setReportMime] = React.useState('')
  const [viewingReport, setViewingReport] = React.useState<{
    url: string
    name?: string
    mime?: string
  } | null>(null)
  const [medicationNote, setMedicationNote] = React.useState('')
  const [notes, setNotes] = React.useState('')
  const [saving, setSaving] = React.useState(false)
  const [formError, setFormError] = React.useState('')
  const [lastSavedRx, setLastSavedRx] = React.useState<PrescriptionRecord | null>(null)
  const [selectedDayFilter, setSelectedDayFilter] = React.useState<string>('')
  const [updatingOutcomeId, setUpdatingOutcomeId] = React.useState<string | null>(null)
  const [emailingRxId, setEmailingRxId] = React.useState<string | null>(null)
  const [emailReminderStatus, setEmailReminderStatus] = React.useState('')

  const irritatedPrescriptions = React.useMemo(
    () => prescriptions.filter((rx) => rx.outcome === 'irritated'),
    [prescriptions],
  )

  const handleSendEmailReminder = async (rx: PrescriptionRecord) => {
    if (!rx.followUpDate) return
    setEmailingRxId(rx.id)
    setEmailReminderStatus('')
    try {
      await sendFollowUpEmailReminder(user, rx)
      setEmailReminderStatus(
        `Follow-up skin check-up reminder emailed for ${rx.followUpDate} (${rx.doctorName}).`,
      )
    } catch (err) {
      setEmailReminderStatus(
        err instanceof Error ? err.message : 'Could not send email reminder.',
      )
    } finally {
      setEmailingRxId(null)
    }
  }

  const upcomingAppointments = React.useMemo(
    () => getUpcomingAppointments(prescriptions),
    [prescriptions],
  )

  const allDatedAppointments = React.useMemo(() => {
    return prescriptions
      .filter((rx) => Boolean(rx.followUpDate && rx.followUpDate.trim()))
      .sort((a, b) => (a.followUpDate || '').localeCompare(b.followUpDate || ''))
  }, [prescriptions])

  const dateMap = React.useMemo(() => {
    const map = new Map<string, PrescriptionRecord[]>()
    for (const rx of allDatedAppointments) {
      const key = (rx.followUpDate || '').trim()
      if (!key) continue
      const existing = map.get(key) ?? []
      existing.push(rx)
      map.set(key, existing)
    }
    return map
  }, [allDatedAppointments])

  const monthDays = React.useMemo(() => {
    const year = viewMonth.getFullYear()
    const month = viewMonth.getMonth()
    const firstWeekday = new Date(year, month, 1).getDay()
    const totalDays = new Date(year, month + 1, 0).getDate()
    const cells: (Date | null)[] = []
    for (let i = 0; i < firstWeekday; i += 1) cells.push(null)
    for (let d = 1; d <= totalDays; d += 1) cells.push(new Date(year, month, d))
    return cells
  }, [viewMonth])

  const displayedAppointments = React.useMemo(() => {
    if (!selectedDayFilter) return allDatedAppointments
    return allDatedAppointments.filter((rx) => rx.followUpDate === selectedDayFilter)
  }, [allDatedAppointments, selectedDayFilter])

  const handleReportFileSelect = (file: File | null) => {
    if (!file) {
      setReportFileName('')
      setReportPreviewUrl('')
      setReportMime('')
      return
    }
    void readReportFileAsDataUrl(file)
      .then((encoded) => {
        setReportFileName(encoded.name)
        setReportPreviewUrl(encoded.dataUrl)
        setReportMime(encoded.mime)
        setFormError('')
      })
      .catch((err) => {
        setReportFileName('')
        setReportPreviewUrl('')
        setReportMime('')
        setFormError(err instanceof Error ? err.message : 'Could not read hospital report file.')
      })
  }

  const handleSaveReminder = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!doctorName.trim()) {
      setFormError('Please enter your dermatologist or doctor name.')
      return
    }
    if (!followUpDate.trim() || recheckMode === 'none') {
      setFormError(
        'Please pick after how many weeks/months (or exact date & time) for your recheck-up.',
      )
      return
    }
    setSaving(true)
    setFormError('')
    try {
      const reportTag = reportFileName ? `[Hospital Report: ${reportFileName}] ` : ''
      const combinedNotes = `${reportTag}${notes.trim()}`.trim()
      const saved = await savePrescription(user, {
        doctorName: doctorName.trim(),
        ...(clinicName.trim() ? { clinicName: clinicName.trim() } : {}),
        visitDate: todayIso,
        condition: 'Dermatology Follow-Up Check-Up',
        medications: [
          {
            name: medicationNote.trim() || 'Follow-Up Skin Assessment',
            dosage: 'As advised',
            frequency: 'Follow-up visit',
            duration: 'Scheduled appointment',
          },
        ],
        followUpDate: followUpDate.trim(),
        followUpTime: followUpTime.trim() || '10:00',
        reminderMinutes,
        ...(combinedNotes ? { notes: combinedNotes } : {}),
        ...(reportFileName ? { reportName: reportFileName } : {}),
        ...(reportPreviewUrl ? { reportDataUrl: reportPreviewUrl } : {}),
        ...(reportMime ? { reportMime } : {}),
      })
      onPrescriptionSaved(saved)
      setLastSavedRx(saved)
      setReportFileName('')
      setReportPreviewUrl('')
      setReportMime('')
      setDoctorName('')
      setClinicName('')
      setMedicationNote('')
      setNotes('')
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not save follow-up reminder.')
    } finally {
      setSaving(false)
    }
  }

  const handleOutcome = async (rx: PrescriptionRecord, outcome: PrescriptionOutcome) => {
    setUpdatingOutcomeId(rx.id)
    try {
      const updated = await updatePrescriptionMeta(user, rx.id, { outcome })
      if (updated) onPrescriptionUpdated(updated)
    } finally {
      setUpdatingOutcomeId(null)
    }
  }

  const handleDelete = async (id: string) => {
    await removePrescription(user, id).catch(() => {})
    onPrescriptionDeleted(id)
    if (lastSavedRx?.id === id) setLastSavedRx(null)
  }

  const lastSavedEvent = lastSavedRx
    ? buildAppointmentEventFromPrescription(lastSavedRx)
    : null

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <Card className="flex flex-wrap items-center justify-between gap-4 border border-teal-500/25">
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
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-teal-700 dark:text-teal-300">
            04 · Follow-Up &amp; Calendar Sync
          </p>
          <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white sm:text-xl">
            Dermatologist Follow-Up Calendar &amp; Reminders
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300 max-w-2xl">
            Add the exact next check-up date and time advised by your dermatologist, export 1-tap reminders to Google Calendar or phone `.ics`, and track medication responses.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" onClick={onOpenDoctors}>
            <MapPin className="h-4 w-4" />
            Find Dermatologist
          </Button>
          <Button type="button" variant="secondary" size="sm" onClick={onOpenHistory}>
            <FolderHeart className="h-4 w-4" />
            History &amp; Flare Compare
          </Button>
        </div>
      </Card>

      {/* Skin Topical Reaction Flag */}
      {irritatedPrescriptions.length > 0 && (
        <div
          data-testid="topical-irritation-alert"
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-300 bg-red-50/90 px-4 py-3 text-xs text-red-900 dark:border-red-400/45 dark:bg-red-950/60 dark:text-red-100"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-300" />
            <div>
              <p className="font-bold">
                Topical Skin Reaction Flagged ({irritatedPrescriptions.length})
              </p>
              <p className="mt-0.5 opacity-90">
                You marked a prescribed skin treatment as <strong>Irritated Skin</strong> (
                {irritatedPrescriptions
                  .map((r) => r.medications.map((m) => m.name).join(', ') || r.doctorName)
                  .slice(0, 2)
                  .join('; ')}
                ). Avoid re-applying irritating products and consult a dermatologist promptly.
              </p>
            </div>
          </div>
          <Button type="button" size="sm" variant="destructive" onClick={onOpenDoctors}>
            <Stethoscope className="h-3.5 w-3.5" />
            Find Dermatologist
          </Button>
        </div>
      )}

      {emailReminderStatus && (
        <div className="rounded-xl border border-teal-500/35 bg-teal-500/10 px-3.5 py-2 text-xs font-medium text-teal-900 dark:text-teal-100">
          {emailReminderStatus}
        </div>
      )}

      {/* Main 2-Column Scheduler + Monthly Calendar Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Schedule Check-Up Form */}
        <Card className="space-y-4 lg:col-span-7">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CalendarPlus className="h-5 w-5 text-teal-600 dark:text-teal-300" />
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Schedule Next Doctor Follow-Up
              </h3>
            </div>
            <Badge variant="default">{upcomingAppointments.length} Upcoming</Badge>
          </div>

          {savedDoctors.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Quick-fill from your Saved Dermatologists:
              </p>
              <div className="flex flex-wrap gap-1.5">
                {savedDoctors.slice(0, 4).map((doc) => (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => {
                      setDoctorName(doc.name)
                      setClinicName(doc.name)
                    }}
                    className="inline-flex items-center gap-1 rounded-full border border-teal-500/30 bg-teal-500/10 px-2.5 py-1 text-xs font-semibold text-teal-800 hover:bg-teal-500/20 dark:text-teal-200 cursor-pointer"
                  >
                    <Stethoscope className="h-3 w-3" />
                    {doc.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          <form onSubmit={handleSaveReminder} className="space-y-3.5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="cal-doctor" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">Dermatologist / Doctor Name *</label>
                <Input
                  id="cal-doctor"
                  value={doctorName}
                  onChange={(e) => setDoctorName(e.target.value)}
                  placeholder="e.g., Dr. Ananya Rao"
                  required
                />
              </div>
              <div>
                <label htmlFor="cal-clinic" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">Clinic / Dermatology Hospital</label>
                <Input
                  id="cal-clinic"
                  value={clinicName}
                  onChange={(e) => setClinicName(e.target.value)}
                  placeholder="e.g., Indiranagar Skin Clinic"
                />
              </div>
            </div>

            <RecheckAutoScheduler
              idPrefix="cal"
              visitDate={todayIso}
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

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="cal-med" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">Check-Up Purpose / Prescribed Treatment</label>
                <Input
                  id="cal-med"
                  value={medicationNote}
                  onChange={(e) => setMedicationNote(e.target.value)}
                  placeholder="e.g., Dermoscopy review / Biopsy check"
                />
              </div>
              <div>
                <label htmlFor="cal-notes" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">Doctor Instructions</label>
                <Input
                  id="cal-notes"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Carry Day-1 baseline scan photos"
                />
              </div>
            </div>

            {formError && <p className="text-xs font-medium text-red-600 dark:text-red-300">{formError}</p>}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Button type="submit" disabled={saving}>
                <Plus className="h-4 w-4" />
                {saving ? 'Saving Reminder...' : 'Save Appointment & Unlock Calendar Sync'}
              </Button>
            </div>
          </form>

          {lastSavedRx && lastSavedEvent && (
            <div
              data-testid="calendar-saved-bar"
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-teal-500/35 bg-teal-500/10 px-3.5 py-2.5 text-xs"
            >
              <span className="inline-flex items-center gap-1.5 font-semibold text-teal-800 dark:text-teal-200">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                Appointment saved for {lastSavedRx.followUpDate} ({lastSavedRx.followUpTime || '10:00'}). Add to your calendar:
              </span>
              <div className="flex flex-wrap gap-2">
                <a
                  href={buildGoogleCalendarUrl(lastSavedEvent)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 font-semibold text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Add to Google Calendar
                </a>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => downloadCalendarIcs(lastSavedEvent)}
                >
                  <Download className="h-3.5 w-3.5" />
                  Download .ics
                </Button>
              </div>
            </div>
          )}
        </Card>

        {/* Right: Interactive Mini Monthly Calendar */}
        <Card className="space-y-4 lg:col-span-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Calendar className="h-5 w-5 text-teal-600 dark:text-teal-300" />
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {viewMonth.toLocaleString(undefined, { month: 'long', year: 'numeric' })}
              </h3>
            </div>
            <div className="flex items-center gap-1">
              <Button
                type="button"
                size="sm"
                variant="outline"
                aria-label="Previous month"
                onClick={() =>
                  setViewMonth(new Date(viewMonth.getFullYear(), viewMonth.getMonth() - 1, 1))
                }
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                aria-label="Next month"
                onClick={() =>
                  setViewMonth(new Date(viewMonth.getFullYear(), viewMonth.getMonth() + 1, 1))
                }
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            {WEEKDAYS.map((w) => (
              <div key={w} className="py-1">
                {w}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1.5 text-center">
            {monthDays.map((cell, idx) => {
              if (!cell) return <div key={`empty-${idx}`} />
              const iso = toIsoDate(cell)
              const count = dateMap.get(iso)?.length ?? 0
              const isToday = iso === todayIso
              const isSelected = iso === selectedDayFilter || iso === followUpDate
              return (
                <button
                  key={iso}
                  type="button"
                  onClick={() => {
                    setFollowUpDate(iso)
                    setSelectedDayFilter((prev) => (prev === iso ? '' : iso))
                  }}
                  className={`relative flex h-10 flex-col items-center justify-center rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-teal-600 text-white shadow-sm'
                      : isToday
                        ? 'border border-teal-500/50 bg-teal-500/15 text-teal-800 dark:text-teal-200'
                        : 'border border-slate-200/70 bg-white/60 text-slate-700 hover:bg-teal-50 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/12'
                  }`}
                >
                  <span>{cell.getDate()}</span>
                  {count > 0 && (
                    <span
                      className={`mt-0.5 h-1.5 w-1.5 rounded-full ${
                        isSelected ? 'bg-white' : 'bg-amber-400'
                      }`}
                    />
                  )}
                </button>
              )
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>Tap any day to pre-fill Follow-Up Date or filter check-ups.</span>
            {selectedDayFilter && (
              <button
                type="button"
                onClick={() => setSelectedDayFilter('')}
                className="font-semibold text-teal-600 dark:text-teal-300 hover:underline cursor-pointer"
              >
                Show all dates ({allDatedAppointments.length})
              </button>
            )}
          </div>
        </Card>
      </div>

      {/* Scheduled Follow-Ups & Reminders List */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <CalendarClock className="h-5 w-5 text-teal-600 dark:text-teal-300" />
            Scheduled Doctor Check-Ups ({displayedAppointments.length})
          </h3>
        </div>

        {displayedAppointments.length === 0 ? (
          <Card className="py-10 text-center space-y-2">
            <CalendarClock className="mx-auto h-8 w-8 text-teal-700/70 dark:text-teal-300/80" />
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              No doctor follow-up appointments scheduled{selectedDayFilter ? ` on ${selectedDayFilter}` : ' yet'}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Use the scheduler above to save your next dermatologist check-up and export 1-tap Google Calendar or Apple/Android `.ics` reminders.
            </p>
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
            {displayedAppointments.map((rx) => {
              const evt = buildAppointmentEventFromPrescription(rx)
              const upcomingMatch = upcomingAppointments.find((u) => u.prescription.id === rx.id)
              const outcomeText = getOutcomeBadgeText(rx.outcome)
              return (
                <Card key={rx.id} className="space-y-3 border border-teal-500/20">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={upcomingMatch?.isSoonOrToday ? 'moderate' : 'low'}>
                          {upcomingMatch ? upcomingMatch.countdownLabel : 'Past Visit'}
                        </Badge>
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 dark:text-slate-200">
                          <Clock className="h-3.5 w-3.5 text-teal-600 dark:text-teal-300" />
                          {rx.followUpDate} · {rx.followUpTime || '10:00'}
                        </span>
                      </div>
                      <h4 className="text-base font-bold text-slate-900 dark:text-white">
                        {rx.doctorName}
                        {rx.clinicName ? ` · ${rx.clinicName}` : ''}
                      </h4>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        {rx.medications.map((m) => m.name).join(', ') || rx.condition || 'Dermatology check-up'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDelete(rx.id)}
                      aria-label={`Delete appointment with ${rx.doctorName}`}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-red-500/15 hover:text-red-400 transition-colors cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  {(rx.reportUrl || rx.reportName || extractLegacyReportName(rx.notes)) && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-teal-500/25 bg-teal-50/70 px-3 py-1.5 text-xs dark:border-teal-400/25 dark:bg-teal-950/35">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <FileText className="h-3.5 w-3.5 shrink-0 text-teal-700 dark:text-teal-300" />
                        <span className="truncate font-semibold text-slate-900 dark:text-white">
                          {rx.reportName || extractLegacyReportName(rx.notes)}
                        </span>
                      </div>
                      {rx.reportUrl ? (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            onClick={() =>
                              setViewingReport({
                                url: rx.reportUrl || '',
                                name: rx.reportName || extractLegacyReportName(rx.notes) || 'Hospital Report',
                                mime: rx.reportMime,
                              })
                            }
                          >
                            <Eye className="h-3 w-3" />
                            <span>View Report</span>
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              downloadReportFile(
                                rx.reportUrl || '',
                                rx.reportName || extractLegacyReportName(rx.notes) || 'hospital-report',
                              )
                            }
                          >
                            <Download className="h-3 w-3" />
                          </Button>
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          Re-upload to preview
                        </span>
                      )}
                    </div>
                  )}

                  {rx.notes && (
                    <p className="rounded-lg bg-slate-100/70 px-3 py-1.5 text-xs text-slate-600 dark:bg-white/6 dark:text-slate-300">
                      {rx.notes}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-2.5 dark:border-white/10">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {outcomeText ? `Outcome (${outcomeText}):` : 'Outcome:'}
                      </span>
                      {(['helped', 'irritated', 'ongoing'] as const).map((status) => (
                        <button
                          key={status}
                          type="button"
                          disabled={updatingOutcomeId === rx.id}
                          onClick={() => handleOutcome(rx, status)}
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                            rx.outcome === status
                              ? status === 'irritated'
                                ? 'bg-red-600 text-white'
                                : status === 'helped'
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-teal-600 text-white'
                              : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-white/15 dark:bg-white/6 dark:text-slate-300 dark:hover:bg-white/14'
                          }`}
                        >
                          {status === 'helped' ? 'Helped' : status === 'irritated' ? 'Irritated' : 'Ongoing'}
                        </button>
                      ))}
                    </div>

                    {evt && (
                      <div className="flex flex-wrap gap-2">
                        <a
                          href={buildGoogleCalendarUrl(evt)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500"
                        >
                          <ExternalLink className="h-3 w-3" />
                          Google Calendar
                        </a>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => downloadCalendarIcs(evt)}
                        >
                          <Download className="h-3 w-3" />
                          .ics
                        </Button>
                        {!user.isDemo && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={emailingRxId === rx.id}
                            onClick={() => void handleSendEmailReminder(rx)}
                          >
                            <Mail className="h-3 w-3" />
                            {emailingRxId === rx.id ? 'Sending...' : 'Email Reminder'}
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                </Card>
              )
            })}
          </div>
        )}
      </div>

      <HospitalReportModal
        open={Boolean(viewingReport)}
        reportUrl={viewingReport?.url || ''}
        reportName={viewingReport?.name}
        reportMime={viewingReport?.mime}
        onClose={() => setViewingReport(null)}
      />
    </div>
  )
}
