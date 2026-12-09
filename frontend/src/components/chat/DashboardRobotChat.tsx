import * as React from 'react'
import {
  Bot,
  CalendarClock,
  CheckCircle2,
  Download,
  ExternalLink,
  KeyRound,
  LogIn,
  MapPin,
  Send,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react'
import { Badge, Button, Input } from '@/components/ui/primitives'
import {
  buildAppointmentEventFromPrescription,
  buildGoogleCalendarUrl,
  computeRecheckDate,
  downloadCalendarIcs,
  getUpcomingAppointments,
} from '@/lib/calendar'
import { getAssistantStatus, savePrescription, sendAssistantChat } from '@/lib/vaultStore'
import type { ThemeMode } from '@/lib/theme'
import type {
  AppUser,
  AssistantAction,
  AssistantChatMessage,
  AssistantStatusResponse,
  LangCode,
  NavTab,
  PrescriptionRecord,
  SavedDoctorRecord,
  ScanRecord,
} from '@/types/app'

export interface DashboardRobotChatProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  user: AppUser | null
  activeTab: NavTab
  lang: LangCode
  theme: ThemeMode
  scans: ScanRecord[]
  prescriptions: PrescriptionRecord[]
  savedDoctors: SavedDoctorRecord[]
  isAdmin?: boolean
  settingsVersion?: number
  onNavigateTab: (tab: NavTab) => void
  onSearchDermatologists: (city: string, radiusKm: number) => void
  onOpenFlareCompare: () => void
  onSetTheme: (theme: ThemeMode) => void
  onSetLang: (lang: LangCode) => void
  onPrescriptionSaved: (rx: PrescriptionRecord) => void
  onEnterPreview?: () => void
  onOpenAuth?: () => void
  onOpenResetPage?: () => void
  onOpenLegal?: (doc: 'privacy' | 'terms') => void
}

const DASHBOARD_STARTER_PROMPTS = [
  'Summarize my scans & next appointment',
  'Find dermatologists in Bengaluru',
  'Schedule follow-up after 3 months',
  'Open Same-Spot Flare Compare',
] as const

const WEBSITE_STARTER_PROMPTS = [
  'What does DermaAI detect?',
  'Find dermatologists in Bengaluru',
  'How to reset password?',
  'Enter Guest Preview',
] as const

function renderFormattedText(raw: string): React.ReactNode {
  const parts = raw.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g)
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold">
          {part.slice(2, -2)}
        </strong>
      )
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <em key={idx} className="italic">
          {part.slice(1, -1)}
        </em>
      )
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>
  })
}

export function DashboardRobotChat({
  open,
  onOpenChange,
  user,
  activeTab,
  lang,
  theme,
  scans,
  prescriptions,
  savedDoctors,
  isAdmin = false,
  settingsVersion = 0,
  onNavigateTab,
  onSearchDermatologists,
  onOpenFlareCompare,
  onSetTheme,
  onSetLang,
  onPrescriptionSaved,
  onEnterPreview,
  onOpenAuth,
  onOpenResetPage,
  onOpenLegal,
}: DashboardRobotChatProps) {
  const [input, setInput] = React.useState('')
  const [sending, setSending] = React.useState(false)
  const [aiStatus, setAiStatus] = React.useState<AssistantStatusResponse | null>(null)
  const [scheduledPreviewByMsg, setScheduledPreviewByMsg] = React.useState<
    Record<string, PrescriptionRecord>
  >({})
  const [messages, setMessages] = React.useState<AssistantChatMessage[]>(() => [
    {
      id: 'welcome-bot',
      role: 'assistant',
      content:
        "Hi! I'm **DermaAI Bot**. I can answer questions about your scans, prescriptions, and model safety — or **take direct actions** like searching dermatologists on the map, opening Flare Compare, and auto-scheduling follow-ups (*with strict privacy & PII masking*).",
      timestamp: new Date().toISOString(),
    },
  ])

  const scrollRef = React.useRef<HTMLDivElement | null>(null)

  React.useEffect(() => {
    let cancelled = false
    getAssistantStatus(user)
      .then((st) => {
        if (!cancelled) setAiStatus(st)
      })
      .catch(() => {
        if (!cancelled) setAiStatus(null)
      })
    return () => {
      cancelled = true
    }
  }, [open, user, settingsVersion])

  React.useEffect(() => {
    if (open && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [open, messages])

  const buildSanitizedContext = () => {
    const upcoming = getUpcomingAppointments(prescriptions)
    const latest = scans[0]
    const canOpenSettings = Boolean(isAdmin) && !user?.isDemo
    return {
      signedIn: Boolean(user),
      isAdmin: canOpenSettings,
      activeTab,
      lang,
      theme,
      scanCount: scans.length,
      rxCount: prescriptions.length,
      doctorsCount: savedDoctors.length,
      ...(latest
        ? {
            latestScan: {
              topClass: latest.topClass,
              riskTier: latest.riskTier,
              confidence: latest.confidence,
              spotLabel: latest.spotLabel || '',
              triggers: latest.triggers || [],
              urgencyWindow: latest.urgencyWindow || '',
            },
          }
        : {}),
      upcomingAppts: upcoming.slice(0, 5).map((u) => ({
        doctorName: u.prescription.doctorName,
        clinicName: u.prescription.clinicName || '',
        followUpDate: u.prescription.followUpDate || '',
        followUpTime: u.prescription.followUpTime || '',
        countdownLabel: u.countdownLabel,
      })),
      savedDoctorNames: savedDoctors.slice(0, 6).map((d) => d.name),
      rxSummaries: prescriptions.slice(0, 5).map((r) => ({
        doctorName: r.doctorName,
        condition: r.condition || '',
        outcome: r.outcome || 'ongoing',
        followUpDate: r.followUpDate || '',
        medNames: r.medications.map((m) => m.name),
      })),
    }
  }

  const promptWorkspaceChoice = (actionLabel: string) => {
    setMessages((prev) => [
      ...prev,
      {
        id: `auth-gate-${Date.now()}`,
        role: 'assistant',
        content: `To **${actionLabel}**, sign in with Gmail/Email so actions save to your real account — or explicitly choose **Guest Preview** if you only want to preview without signing in.`,
        actions: [
          { type: 'open_auth', label: 'Sign In to My Account' },
          { type: 'enter_preview', label: 'Enter Guest Preview' },
        ],
        timestamp: new Date().toISOString(),
      },
    ])
  }

  const executeSingleAction = async (act: AssistantAction, msgId: string) => {
    if (act.type === 'enter_preview') {
      onEnterPreview?.()
      return
    }
    if (act.type === 'open_auth') {
      onOpenAuth?.()
      onOpenChange(false)
      return
    }
    if (act.type === 'open_reset') {
      onOpenResetPage?.()
      return
    }
    if (act.type === 'open_legal') {
      onOpenLegal?.(act.doc)
      return
    }
    if (act.type === 'set_theme') {
      onSetTheme(act.theme)
      return
    }
    if (act.type === 'set_lang') {
      onSetLang(act.lang)
      return
    }
    if (!user) {
      promptWorkspaceChoice(act.label || 'open this workspace tool')
      return
    }
    if (act.type === 'navigate') {
      if (act.tab === 'settings' && (!isAdmin || user.isDemo)) {
        return
      }
      onNavigateTab(act.tab)
      return
    }
    if (act.type === 'search_dermatologists') {
      onSearchDermatologists(act.city, act.radiusKm || 15)
      return
    }
    if (act.type === 'open_flare_compare') {
      onOpenFlareCompare()
      return
    }
    if (act.type === 'schedule_followup') {
      const todayIso = new Date().toISOString().slice(0, 10)
      const targetDate =
        act.exactDate || computeRecheckDate(todayIso, act.amount || 1, act.unit || 'months')
      const saved = await savePrescription(user, {
        doctorName: act.doctorName || 'Dermatologist',
        ...(act.clinicName ? { clinicName: act.clinicName } : {}),
        visitDate: todayIso,
        condition: 'Auto-Scheduled Dermatology Follow-Up',
        medications: [
          {
            name: 'Follow-Up Skin Recheck-Up',
            dosage: 'As advised',
            frequency: 'Scheduled visit',
            duration: `+${act.amount} ${act.unit}`,
          },
        ],
        followUpDate: targetDate,
        followUpTime: act.time || '10:30',
        reminderMinutes: 1440,
        notes: 'Scheduled automatically via DermaAI Bot.',
      })
      onPrescriptionSaved(saved)
      setScheduledPreviewByMsg((prev) => ({ ...prev, [msgId]: saved }))
    }
  }

  const sendMessage = async (textOverride?: string) => {
    const clean = (textOverride ?? input).trim()
    if (!clean || sending) return
    if (!textOverride) setInput('')

    const userMsg: AssistantChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: clean,
      timestamp: new Date().toISOString(),
    }
    const nextHistory = [...messages, userMsg]
    setMessages(nextHistory)
    setSending(true)

    try {
      const res = await sendAssistantChat(user, {
        message: clean,
        history: nextHistory.slice(-6).map((m) => ({ role: m.role, content: m.content })),
        context: buildSanitizedContext(),
      })

      const botId = `a-${Date.now()}`
      const canOpenSettings = Boolean(isAdmin) && !user?.isDemo
      const defaultKeyActions: AssistantAction[] = res.requiresKey
        ? canOpenSettings
          ? [{ type: 'navigate', tab: 'settings', label: 'Add Groq API Key (Settings)' }]
          : user
            ? []
            : [
                { type: 'open_auth', label: 'Sign In' },
                { type: 'enter_preview', label: 'Enter Guest Preview' },
              ]
        : []
      const botActions =
        res.actions && res.actions.length > 0 ? res.actions : defaultKeyActions

      const botMsg: AssistantChatMessage = {
        id: botId,
        role: 'assistant',
        content: res.reply,
        actions: botActions,
        provider: res.provider,
        requiresKey: res.requiresKey,
        keySource: res.keySource,
        timestamp: new Date().toISOString(),
      }
      setMessages((prev) => [...prev, botMsg])

      if (res.keySource) {
        setAiStatus({
          aiReady: !res.requiresKey,
          sharedAiAvailable: res.keySource === 'admin',
          keySource: res.keySource,
        })
      }

      // Only auto-execute real AI actions (never key-gate fallback or silent guest transitions)
      if (!res.requiresKey) {
        for (const act of botActions) {
          if (act.type === 'enter_preview') {
            continue
          } else if (
            act.type === 'set_theme' ||
            act.type === 'set_lang' ||
            act.type === 'open_reset' ||
            act.type === 'open_legal'
          ) {
            await executeSingleAction(act, botId)
          } else if (
            user &&
            (act.type === 'navigate' ||
              act.type === 'search_dermatologists' ||
              act.type === 'open_flare_compare' ||
              act.type === 'schedule_followup')
          ) {
            await executeSingleAction(act, botId)
          }
        }
      }
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Assistant request failed.'
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          content: errMsg,
          timestamp: new Date().toISOString(),
        },
      ])
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="no-print fixed bottom-5 right-5 z-40 flex flex-col items-end gap-3">
      {open && (
        <div
          data-testid="robot-chat-panel"
          role="dialog"
          aria-label="DermaAI Robot Assistant"
          className="flex h-[510px] max-h-[78vh] w-[370px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-[24px] border border-teal-400/30 bg-white/95 shadow-2xl backdrop-blur-2xl dark:bg-[#050a0c]/95"
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-slate-200/80 bg-gradient-to-r from-teal-900/10 to-emerald-900/5 px-4 py-3 dark:border-white/12 dark:from-teal-950/60 dark:to-black">
            <div className="flex items-center gap-2.5">
              <div className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-teal-500 to-emerald-600 text-white shadow-md">
                <Bot className="h-5 w-5" aria-hidden="true" />
                <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-emerald-400 dark:border-[#050a0c]" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-sm font-bold text-slate-900 dark:text-white">
                    DermaAI Bot
                  </span>
                  <Badge variant="low" className="text-[10px] px-1.5 py-0">
                    PII Masked
                  </Badge>
                  {aiStatus && (
                    <Badge
                      variant={aiStatus.aiReady ? 'low' : 'neutral'}
                      className="text-[10px] px-1.5 py-0"
                    >
                      {aiStatus.keySource === 'admin'
                        ? 'Shared AI Ready'
                        : aiStatus.aiReady
                          ? 'Groq Key Active'
                          : 'Groq Key Required'}
                    </Badge>
                  )}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Retrieves scans, searches maps &amp; schedules visits
                </p>
              </div>
            </div>
            <button
              type="button"
              data-testid="robot-chat-close"
              aria-label="Close DermaAI Bot"
              onClick={() => onOpenChange(false)}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-white/10 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Key Gate Banner when neither personal nor shared Admin Groq key is active */}
          {aiStatus && !aiStatus.aiReady && (
            <div
              data-testid="robot-key-required-banner"
              className="flex items-center justify-between gap-2 border-b border-amber-500/30 bg-amber-500/12 px-3.5 py-2 text-[11px] text-amber-900 dark:text-amber-200"
            >
              <div className="flex items-center gap-1.5">
                <KeyRound className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                <span>
                  {isAdmin && !user?.isDemo
                    ? 'Add your Groq API Key in Settings before running AI actions.'
                    : user
                      ? 'DermaAI Assistant awaits Admin Shared Groq Key activation.'
                      : 'Sign in or wait for Admin to enable the Shared Groq API Key.'}
                </span>
              </div>
              {isAdmin && !user?.isDemo ? (
                <button
                  type="button"
                  onClick={() => onNavigateTab('settings')}
                  className="shrink-0 rounded-md bg-amber-500/20 px-2 py-0.5 font-semibold hover:bg-amber-500/30 cursor-pointer"
                >
                  Settings
                </button>
              ) : !user ? (
                <button
                  type="button"
                  onClick={() => {
                    onOpenAuth?.()
                    onOpenChange(false)
                  }}
                  className="shrink-0 rounded-md bg-amber-500/20 px-2 py-0.5 font-semibold hover:bg-amber-500/30 cursor-pointer"
                >
                  Sign In
                </button>
              ) : null}
            </div>
          )}

          {/* Messages */}
          <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-3.5 text-xs">
            {messages.map((m) => {
              const savedAppt = scheduledPreviewByMsg[m.id]
              const apptEvt = savedAppt ? buildAppointmentEventFromPrescription(savedAppt) : null
              return (
                <div
                  key={m.id}
                  className={`flex flex-col gap-1.5 ${
                    m.role === 'user' ? 'items-end' : 'items-start'
                  }`}
                >
                  <div
                    className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 leading-relaxed whitespace-pre-wrap ${
                      m.role === 'user'
                        ? 'bg-gradient-to-r from-teal-700 to-emerald-600 text-white shadow-sm'
                        : 'border border-slate-200/80 bg-slate-50/90 text-slate-800 dark:border-white/12 dark:bg-white/6 dark:text-slate-100'
                    }`}
                  >
                    {renderFormattedText(m.content)}
                  </div>

                  {m.actions && m.actions.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {m.actions.map((act, idx) => (
                        <button
                          key={`${m.id}-act-${idx}`}
                          type="button"
                          onClick={() => void executeSingleAction(act, m.id)}
                          className="inline-flex items-center gap-1 rounded-full border border-teal-500/35 bg-teal-500/12 px-2.5 py-1 text-[11px] font-semibold text-teal-800 hover:bg-teal-500/20 dark:text-teal-200 cursor-pointer"
                        >
                          {act.type === 'search_dermatologists' ? (
                            <MapPin className="h-3 w-3" />
                          ) : act.type === 'schedule_followup' ? (
                            <CalendarClock className="h-3 w-3" />
                          ) : act.type === 'open_auth' ? (
                            <LogIn className="h-3 w-3" />
                          ) : (
                            <Sparkles className="h-3 w-3" />
                          )}
                          <span>{act.label || act.type}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  {savedAppt && apptEvt && (
                    <div className="w-full rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-2.5 text-[11px] space-y-2">
                      <div className="flex items-center gap-1.5 font-semibold text-emerald-800 dark:text-emerald-200">
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                        <span>
                          Scheduled {savedAppt.followUpDate} at {savedAppt.followUpTime || '10:30'}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <a
                          href={buildGoogleCalendarUrl(apptEvt)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-2 py-1 font-semibold text-white hover:bg-teal-600"
                        >
                          <ExternalLink className="h-3 w-3" />
                          Google Calendar
                        </a>
                        <button
                          type="button"
                          onClick={() => downloadCalendarIcs(apptEvt)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1 font-semibold text-slate-800 hover:bg-slate-100 dark:border-white/20 dark:bg-white/10 dark:text-white cursor-pointer"
                        >
                          <Download className="h-3 w-3" />
                          .ics
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )
            })}

            {sending && (
              <div className="flex items-center gap-2 text-xs text-teal-600 dark:text-teal-300">
                <Bot className="h-4 w-4 animate-pulse" />
                <span>Thinking securely (PII masked)...</span>
              </div>
            )}

            {messages.length <= 2 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {(user ? DASHBOARD_STARTER_PROMPTS : WEBSITE_STARTER_PROMPTS).map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => void sendMessage(q)}
                    className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-teal-50 dark:border-white/15 dark:bg-white/5 dark:text-slate-300 dark:hover:bg-white/12 cursor-pointer"
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void sendMessage()
            }}
            className="border-t border-slate-200/80 bg-white/80 p-3 dark:border-white/12 dark:bg-black/70"
          >
            <div className="flex items-center gap-2">
              <Input
                data-testid="robot-chat-input"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask anything or give a command..."
                className="h-10 text-xs"
              />
              <Button
                type="submit"
                size="sm"
                data-testid="robot-chat-send"
                disabled={sending || !input.trim()}
                aria-label="Send message"
              >
                <Send className="h-4 w-4" />
              </Button>
            </div>
            <p className="mt-1.5 flex items-center gap-1 text-[10px] text-slate-500 dark:text-slate-400">
              <ShieldCheck className="h-3 w-3 text-emerald-500" />
              <span>Emails, phone numbers &amp; owner info are automatically masked.</span>
            </p>
          </form>
        </div>
      )}

      {/* Floating Bottom-Right Robot Launcher Button */}
      <button
        type="button"
        data-testid="robot-chat-toggle"
        aria-label={open ? 'Close DermaAI Robot Assistant' : 'Open DermaAI Robot Assistant'}
        onClick={() => onOpenChange(!open)}
        className="group relative flex items-center gap-2.5 rounded-full border border-teal-400/45 bg-gradient-to-r from-teal-700 to-emerald-600 px-4 py-3 text-white shadow-xl shadow-teal-950/50 transition-transform duration-200 hover:scale-105 cursor-pointer"
      >
        <span className="relative flex h-6 w-6 items-center justify-center">
          <Bot className="h-5 w-5" aria-hidden="true" />
          <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-emerald-300 animate-ping opacity-75" />
          <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-emerald-300" />
        </span>
        <span className="hidden sm:inline text-xs font-bold tracking-wide">
          {open ? 'Hide Bot' : 'DermaAI Bot'}
        </span>
      </button>
    </div>
  )
}
