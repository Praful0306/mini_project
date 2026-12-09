import * as React from 'react'
import {
  CalendarClock,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  FileUp,
  Sparkles,
  X,
} from 'lucide-react'
import { isPdfReport, openReportInNewTab } from '@/lib/reportFile'
import { Badge, Input } from '@/components/ui/primitives'
import {
  computeRecheckDate,
  describeIntervalFromVisit,
  type RecheckUnit,
} from '@/lib/calendar'

export type RecheckMode = 'offset' | 'exact' | 'none' | ''

export interface RecheckAutoSchedulerProps {
  visitDate: string
  followUpDate: string
  onFollowUpDateChange: (date: string) => void
  followUpTime: string
  onFollowUpTimeChange: (time: string) => void
  reminderMinutes: number
  onReminderMinutesChange: (mins: number) => void
  reportFileName: string
  reportPreviewUrl: string
  onReportFileSelect: (file: File | null) => void
  mode: RecheckMode
  onModeChange: (mode: 'offset' | 'exact' | 'none') => void
  idPrefix?: string
}

const INTERVAL_PRESETS: { label: string; amount: number; unit: RecheckUnit }[] = [
  { label: '+1 Week', amount: 1, unit: 'weeks' },
  { label: '+2 Weeks', amount: 2, unit: 'weeks' },
  { label: '+1 Month', amount: 1, unit: 'months' },
  { label: '+2 Months', amount: 2, unit: 'months' },
  { label: '+3 Months', amount: 3, unit: 'months' },
  { label: '+6 Months', amount: 6, unit: 'months' },
]

const TIME_SLOTS = [
  { label: '9:30 AM', value: '09:30' },
  { label: '10:30 AM', value: '10:30' },
  { label: '11:30 AM', value: '11:30' },
  { label: '4:30 PM', value: '16:30' },
  { label: '6:00 PM', value: '18:00' },
] as const

export function RecheckAutoScheduler({
  visitDate,
  followUpDate,
  onFollowUpDateChange,
  followUpTime,
  onFollowUpTimeChange,
  reminderMinutes,
  onReminderMinutesChange,
  reportFileName,
  reportPreviewUrl,
  onReportFileSelect,
  mode,
  onModeChange,
  idPrefix = 'recheck',
}: RecheckAutoSchedulerProps) {
  const fileInputRef = React.useRef<HTMLInputElement | null>(null)
  const [customAmount, setCustomAmount] = React.useState(1)
  const [customUnit, setCustomUnit] = React.useState<RecheckUnit>('months')

  const applyInterval = (amount: number, unit: RecheckUnit) => {
    setCustomAmount(amount)
    setCustomUnit(unit)
    onModeChange('offset')
    const calculated = computeRecheckDate(visitDate, amount, unit)
    onFollowUpDateChange(calculated)
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null
    onReportFileSelect(file)
    if (file && !followUpDate && mode !== 'none') {
      // Immediately ask & pre-select 1 Month so user can adjust months/weeks/exact date + time
      onModeChange('offset')
    }
  }

  const intervalDescription =
    followUpDate && mode !== 'none'
      ? describeIntervalFromVisit(visitDate, followUpDate)
      : ''

  return (
    <div className="space-y-4 rounded-2xl border border-teal-500/35 bg-teal-50/75 p-4 dark:border-teal-400/30 dark:bg-[#071518]/85">
      {/* Step 1: Upload Hospital Report / Prescription Paper */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileUp className="h-4 w-4 text-teal-700 dark:text-teal-300" aria-hidden="true" />
            <span className="text-xs font-bold uppercase tracking-wider text-teal-900 dark:text-teal-200">
              1. Upload Hospital Report / Prescription (Optional)
            </span>
          </div>
          {reportFileName && (
            <button
              type="button"
              onClick={() => {
                onReportFileSelect(null)
                if (fileInputRef.current) fileInputRef.current.value = ''
              }}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-semibold text-red-600 hover:bg-red-500/10 dark:text-red-300 cursor-pointer"
            >
              <X className="h-3 w-3" />
              Remove File
            </button>
          )}
        </div>

        <input
          ref={fileInputRef}
          id={`${idPrefix}-report-file`}
          type="file"
          accept="image/*,.pdf"
          onChange={handleFileChange}
          className="sr-only"
        />

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            data-testid={`${idPrefix}-upload-report-btn`}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-xl border border-dashed border-teal-600/50 bg-white/90 px-3.5 py-2 text-xs font-semibold text-teal-900 transition-colors hover:bg-teal-100/70 dark:border-teal-400/40 dark:bg-white/8 dark:text-teal-100 dark:hover:bg-white/15 cursor-pointer"
          >
            <FileUp className="h-4 w-4 text-teal-600 dark:text-teal-300" />
            <span>{reportFileName ? 'Replace Hospital Report' : 'Upload Hospital Report (Photo / PDF)'}</span>
          </button>

          {reportFileName ? (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1.5">
              {reportPreviewUrl && !isPdfReport(reportPreviewUrl, reportFileName) ? (
                <img
                  src={reportPreviewUrl}
                  alt="Uploaded hospital report preview"
                  className="h-8 w-8 rounded-md object-cover border border-white/20"
                />
              ) : (
                <FileText className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-300" />
              )}
              <span className="max-w-[200px] truncate text-xs font-semibold text-emerald-800 dark:text-emerald-200">
                {reportFileName}
              </span>
              {reportPreviewUrl && (
                <button
                  type="button"
                  onClick={() => openReportInNewTab(reportPreviewUrl)}
                  className="inline-flex items-center gap-1 rounded-md bg-emerald-600/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-600/25 dark:text-emerald-200 cursor-pointer"
                >
                  <Eye className="h-3 w-3" />
                  <span>Preview</span>
                </button>
              )}
            </div>
          ) : (
            <span className="text-[11px] text-slate-600 dark:text-slate-400">
              Attach discharge summary, prescription slip, or lab/biopsy PDF — then tell us your recheck-up below.
            </span>
          )}
        </div>
      </div>

      {/* Step 2: Interactive Recheck-Up Prompt Right During Report Upload */}
      <div className="space-y-3 border-t border-teal-500/20 pt-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CalendarClock className="h-4 w-4 text-teal-700 dark:text-teal-300" aria-hidden="true" />
            <span className="text-xs font-bold uppercase tracking-wider text-teal-900 dark:text-teal-200">
              2. Auto-Schedule Recheck-Up From This Report
            </span>
          </div>
          {reportFileName && (
            <Badge variant="default" className="gap-1">
              <Sparkles className="h-3 w-3" />
              Asked on Upload
            </Badge>
          )}
        </div>

        <p className="text-xs font-medium text-slate-700 dark:text-slate-200">
          What did the hospital / doctor tell you on the report? Pick <strong>after how many weeks/months</strong> or <strong>exact date &amp; time</strong> and we auto-schedule everything for you:
        </p>

        {/* Question A: Quick "After How Many Months / Weeks?" Presets */}
        <div className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
            After how many weeks / months for recheck-up?
          </p>
          <div className="flex flex-wrap items-center gap-1.5">
            {INTERVAL_PRESETS.map((preset) => {
              const targetDate = computeRecheckDate(visitDate, preset.amount, preset.unit)
              const active = mode === 'offset' && followUpDate === targetDate
              return (
                <button
                  key={preset.label}
                  type="button"
                  data-testid={`${idPrefix}-preset-${preset.amount}${preset.unit}`}
                  onClick={() => applyInterval(preset.amount, preset.unit)}
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-teal-600 text-white shadow-xs'
                      : 'border border-slate-300 bg-white text-slate-700 hover:bg-teal-50 dark:border-white/15 dark:bg-white/8 dark:text-slate-200 dark:hover:bg-white/15'
                  }`}
                >
                  {preset.label}
                </button>
              )
            })}

            <button
              type="button"
              onClick={() => onModeChange('exact')}
              className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                mode === 'exact'
                  ? 'bg-teal-600 text-white shadow-xs'
                  : 'border border-slate-300 bg-white text-slate-700 hover:bg-teal-50 dark:border-white/15 dark:bg-white/8 dark:text-slate-200 dark:hover:bg-white/15'
              }`}
            >
              Pick Exact Date
            </button>

            <button
              type="button"
              onClick={() => {
                onModeChange('none')
                onFollowUpDateChange('')
              }}
              className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                mode === 'none'
                  ? 'bg-slate-700 text-white'
                  : 'border border-slate-300 bg-white text-slate-600 hover:bg-slate-100 dark:border-white/15 dark:bg-white/5 dark:text-slate-400 dark:hover:bg-white/12'
              }`}
            >
              No Recheck-Up Needed
            </button>
          </div>

          {mode !== 'none' && (
            <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
              <span className="text-slate-600 dark:text-slate-300 font-medium">Custom interval:</span>
              <span className="text-slate-600 dark:text-slate-300">After</span>
              <input
                type="number"
                min={1}
                max={36}
                aria-label="Recheck-up interval number"
                value={customAmount}
                onChange={(e) => applyInterval(Number(e.target.value) || 1, customUnit)}
                className="h-9 w-16 rounded-xl border border-slate-300 bg-white px-2.5 text-center text-sm font-semibold text-slate-900 dark:border-white/18 dark:bg-[#0b1315] dark:text-white"
              />
              <select
                aria-label="Recheck-up interval unit"
                value={customUnit}
                onChange={(e) => applyInterval(customAmount, e.target.value as RecheckUnit)}
                className="h-9 rounded-xl border border-slate-300 bg-white px-2.5 text-sm font-medium text-slate-900 dark:border-white/18 dark:bg-[#0b1315] dark:text-white"
              >
                <option value="days">Days</option>
                <option value="weeks">Weeks</option>
                <option value="months">Months</option>
              </select>
              <span className="text-slate-500 dark:text-slate-400">from report date ({visitDate})</span>
            </div>
          )}
        </div>

        {/* Question B: Exact Date, Time Slots, and Alert Timing */}
        {mode !== 'none' && (
          <div className="space-y-3 pt-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300 mr-1">
                <Clock className="h-3 w-3" />
                Recheck-Up Time:
              </span>
              {TIME_SLOTS.map((slot) => (
                <button
                  key={slot.value}
                  type="button"
                  onClick={() => onFollowUpTimeChange(slot.value)}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                    followUpTime === slot.value
                      ? 'bg-teal-600 text-white'
                      : 'border border-slate-300 bg-white text-slate-700 hover:bg-teal-50 dark:border-white/15 dark:bg-white/8 dark:text-slate-200 dark:hover:bg-white/15'
                  }`}
                >
                  {slot.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <label
                  htmlFor={`${idPrefix}-followup-date`}
                  className="text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  Recheck-Up Date (Auto-Filled)
                </label>
                <Input
                  id={`${idPrefix}-followup-date`}
                  type="date"
                  aria-label="Next Appointment Date"
                  value={followUpDate}
                  onChange={(e) => {
                    onModeChange('exact')
                    onFollowUpDateChange(e.target.value)
                  }}
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor={`${idPrefix}-followup-time`}
                  className="text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  Appointment Time
                </label>
                <Input
                  id={`${idPrefix}-followup-time`}
                  type="time"
                  aria-label="Appointment Time"
                  value={followUpTime}
                  onChange={(e) => onFollowUpTimeChange(e.target.value)}
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor={`${idPrefix}-remind-mins`}
                  className="text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  Calendar Alert Timing
                </label>
                <select
                  id={`${idPrefix}-remind-mins`}
                  value={reminderMinutes}
                  onChange={(e) => onReminderMinutesChange(Number(e.target.value))}
                  aria-label="Calendar Alert Timing"
                  className="flex min-h-[44px] w-full rounded-xl border border-slate-300 bg-white/95 px-3 py-2 text-sm text-slate-900 dark:border-white/18 dark:bg-[#0b1315] dark:text-white"
                >
                  <option value={1440}>1 day before (24 hrs)</option>
                  <option value={180}>3 hours before</option>
                  <option value={60}>1 hour before</option>
                  <option value={30}>30 mins before</option>
                </select>
              </div>
            </div>
          </div>
        )}

        {/* Live Auto-Schedule Preview */}
        {followUpDate && mode !== 'none' && (
          <div
            data-testid={`${idPrefix}-auto-preview`}
            className="flex flex-wrap items-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/12 px-3 py-2 text-xs font-semibold text-emerald-900 dark:text-emerald-200"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-300" />
            <span>
              Will auto-schedule on <strong>{followUpDate}</strong> at{' '}
              <strong>{followUpTime || '10:00'}</strong>
              {intervalDescription ? ` · ${intervalDescription}` : ''}
            </span>
          </div>
        )}
      </div>
    </div>
  )
}
