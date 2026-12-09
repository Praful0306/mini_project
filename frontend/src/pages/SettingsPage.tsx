import * as React from 'react'
import {
  ArrowLeft,
  Bot,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Plus,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
} from 'lucide-react'
import { Badge, Button, Card, Input } from '@/components/ui/primitives'
import { loadUserSettings, saveAdminGroqKey, saveUserSettings } from '@/lib/vaultStore'
import type { AppUser, LangCode, UserSettingsState } from '@/types/app'

export interface SettingsPageProps {
  user: AppUser
  lang: LangCode
  onOpenRobotChat?: () => void
  onBackDashboard?: () => void
  onSettingsUpdated?: () => void
}

interface PendingExtraKeyRow {
  label: string
  value: string
}

export function SettingsPage({
  user,
  onOpenRobotChat,
  onBackDashboard,
  onSettingsUpdated,
}: SettingsPageProps) {
  const [loading, setLoading] = React.useState(true)
  const [saving, setSaving] = React.useState(false)
  const [savedNotice, setSavedNotice] = React.useState('')
  const [errorMsg, setErrorMsg] = React.useState('')

  const [fullName, setFullName] = React.useState('')
  const [phone, setPhone] = React.useState('')
  const [email, setEmail] = React.useState('')

  const [groqInput, setGroqInput] = React.useState('')
  const [showGroq, setShowGroq] = React.useState(false)
  const [settingsState, setSettingsState] = React.useState<UserSettingsState | null>(null)

  const [extraRows, setExtraRows] = React.useState<PendingExtraKeyRow[]>([])

  const [adminGroqInput, setAdminGroqInput] = React.useState('')
  const [showAdminGroq, setShowAdminGroq] = React.useState(false)
  const [adminSharedEnabled, setAdminSharedEnabled] = React.useState(false)
  const [adminSaving, setAdminSaving] = React.useState(false)

  React.useEffect(() => {
    let cancelled = false
    loadUserSettings(user)
      .then((loaded) => {
        if (cancelled) return
        setSettingsState(loaded)
        setFullName(loaded.fullName || (user.isDemo ? '' : user.displayName))
        setPhone(loaded.phone || '')
        setEmail(loaded.email || (user.isDemo ? '' : user.email))
        setAdminSharedEnabled(Boolean(loaded.sharedAiEnabled))
      })
      .catch(() => {
        if (!cancelled) {
          setFullName(user.isDemo ? '' : user.displayName)
          setEmail(user.isDemo ? '' : user.email)
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [user])

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setErrorMsg('')
    setSavedNotice('')
    try {
      const updated = await saveUserSettings(user, {
        fullName,
        phone,
        email,
        ...(groqInput.trim() ? { groqApiKey: groqInput.trim() } : {}),
        ...(extraRows.length > 0
          ? {
              extraApiKeys: extraRows
                .filter((r) => r.label.trim() && r.value.trim())
                .map((r) => ({ label: r.label.trim(), value: r.value.trim() })),
            }
          : {}),
      })
      setSettingsState(updated)
      setGroqInput('')
      setExtraRows([])
      onSettingsUpdated?.()
      setSavedNotice(
        'Profile and masked API settings saved securely. Your personal contact data stays hidden from AI prompts.',
      )
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save settings.')
    } finally {
      setSaving(false)
    }
  }

  const handleClearGroq = async () => {
    setSaving(true)
    setErrorMsg('')
    try {
      const updated = await saveUserSettings(user, {
        fullName,
        phone,
        email,
        clearGroqKey: true,
      })
      setSettingsState(updated)
      setGroqInput('')
      onSettingsUpdated?.()
      setSavedNotice('Groq API key cleared.')
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not clear key.')
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteExtraKey = async (label: string) => {
    setSaving(true)
    try {
      const updated = await saveUserSettings(user, {
        fullName,
        phone,
        email,
        extraApiKeys: [{ label, clear: true }],
      })
      setSettingsState(updated)
      onSettingsUpdated?.()
    } finally {
      setSaving(false)
    }
  }

  const handleSaveAdminGroq = async () => {
    setAdminSaving(true)
    setErrorMsg('')
    setSavedNotice('')
    try {
      const updated = await saveAdminGroqKey(user, {
        ...(adminGroqInput.trim() ? { groqApiKey: adminGroqInput.trim() } : {}),
        sharedAiEnabled: adminSharedEnabled,
      })
      setSettingsState(updated)
      setAdminSharedEnabled(Boolean(updated.sharedAiEnabled))
      setAdminGroqInput('')
      onSettingsUpdated?.()
      setSavedNotice(
        updated.sharedAiAvailable
          ? 'Admin Shared Platform Groq key is active — all users can now talk to DermaAI using shared limits.'
          : 'Admin Shared Platform Groq configuration updated.',
      )
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not update Admin Groq key.')
    } finally {
      setAdminSaving(false)
    }
  }

  const handleClearAdminGroq = async () => {
    setAdminSaving(true)
    setErrorMsg('')
    setSavedNotice('')
    try {
      const updated = await saveAdminGroqKey(user, {
        clearGroqKey: true,
        sharedAiEnabled: false,
      })
      setSettingsState(updated)
      setAdminSharedEnabled(false)
      setAdminGroqInput('')
      onSettingsUpdated?.()
      setSavedNotice('Admin Shared Platform Groq key cleared.')
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not clear Admin Groq key.')
    } finally {
      setAdminSaving(false)
    }
  }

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
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-teal-700 dark:text-teal-300">
              06 · Profile &amp; API Key Vault
            </p>
            <Badge variant="moderate" className="text-[10px] px-2 py-0.5">
              Admin Only
            </Badge>
          </div>
          <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white sm:text-xl">
            Patient Settings, Profile &amp; AI Assistant Keys
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300 max-w-2xl">
            Manage your private patient details and connect your Groq API key for the bottom-right DermaAI Robot Assistant. Personal details and keys are masked before any AI request.
          </p>
        </div>

        {onOpenRobotChat && (
          <Button type="button" variant="secondary" size="sm" onClick={onOpenRobotChat}>
            <Bot className="h-4 w-4" />
            <span>Open Robot Assistant</span>
          </Button>
        )}
      </Card>

      {loading ? (
        <Card className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
          Loading private settings...
        </Card>
      ) : user.isDemo || !settingsState?.isAdmin ? (
        <Card
          data-testid="admin-only-guard"
          className="space-y-3 border border-amber-500/30 bg-amber-500/8 py-8 text-center"
        >
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-500">
            <Lock className="h-5 w-5" />
          </div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            Administrator Access Required
          </h3>
          <p className="mx-auto max-w-md text-xs text-slate-600 dark:text-slate-300">
            Page 06 (Settings &amp; API Vault) is restricted strictly to authorized Admin accounts.
          </p>
          {onBackDashboard && (
            <div className="pt-1">
              <Button type="button" size="sm" onClick={onBackDashboard}>
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Return to Dashboard</span>
              </Button>
            </div>
          )}
        </Card>
      ) : (
        <form onSubmit={handleSave} className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Private Profile */}
            <Card className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <UserCheck className="h-5 w-5 text-teal-600 dark:text-teal-300" />
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Private Patient Profile
                  </h3>
                </div>
                <Badge variant="low" className="gap-1">
                  <Lock className="h-3 w-3" />
                  Hidden from AI
                </Badge>
              </div>

              <div className="space-y-3">
                <div>
                  <label
                    htmlFor="settings-name"
                    className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200"
                  >
                    Full Name
                  </label>
                  <Input
                    id="settings-name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Enter your name"
                  />
                </div>

                <div>
                  <label
                    htmlFor="settings-phone"
                    className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200"
                  >
                    Phone Number (Private — Masked from AI)
                  </label>
                  <Input
                    id="settings-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 98XXXXXXXX"
                  />
                </div>

                <div>
                  <label
                    htmlFor="settings-email"
                    className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200"
                  >
                    Email Address (Private — Masked from AI)
                  </label>
                  <Input
                    id="settings-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                  />
                </div>
              </div>
            </Card>

            {/* Groq & Additional API Key Boxes */}
            <Card className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <KeyRound className="h-5 w-5 text-teal-600 dark:text-teal-300" />
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    AI &amp; Service API Keys
                  </h3>
                </div>
                <Badge variant={settingsState?.hasGroqKey ? 'low' : 'neutral'}>
                  {settingsState?.hasGroqKey ? 'Groq Connected' : 'Groq Not Set'}
                </Badge>
              </div>

              {/* Groq API Key Box */}
              <div className="space-y-2 rounded-2xl border border-teal-500/25 bg-teal-500/6 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="settings-groq-key"
                    className="text-xs font-bold uppercase tracking-wider text-teal-800 dark:text-teal-200"
                  >
                    Groq API Key (Dashboard Robot Assistant)
                  </label>
                  {settingsState?.groqKeyMask && (
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                        Saved: {settingsState.groqKeyMask}
                      </span>
                      <button
                        type="button"
                        onClick={handleClearGroq}
                        className="text-[11px] font-semibold text-red-500 hover:underline cursor-pointer"
                      >
                        Clear
                      </button>
                    </div>
                  )}
                </div>

                <div className="relative">
                  <Input
                    id="settings-groq-key"
                    type={showGroq ? 'text' : 'password'}
                    value={groqInput}
                    onChange={(e) => setGroqInput(e.target.value)}
                    placeholder={
                      settingsState?.groqKeyMask
                        ? 'Enter new gsk_... key to replace saved key'
                        : 'gsk_xxxxxxxxxxxxxxxxxxxxxxxx'
                    }
                    className="pr-10 font-mono text-xs"
                    autoComplete="off"
                  />
                  <button
                    type="button"
                    aria-label={showGroq ? 'Hide Groq API key' : 'Show Groq API key'}
                    onClick={() => setShowGroq((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                  >
                    {showGroq ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Used strictly server-side with automatic PII redaction before sending prompts to Groq.
                </p>
                {settingsState?.sharedAiAvailable && (
                  <p className="rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-200">
                    Platform Shared AI is active — users can talk with the assistant right away using Admin limits without adding their own key.
                  </p>
                )}
              </div>

              {/* Additional API Keys List */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    Additional API Key Boxes
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setExtraRows((prev) => [...prev, { label: '', value: '' }])
                    }
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add API Key Box</span>
                  </Button>
                </div>

                {settingsState?.extraKeys && settingsState.extraKeys.length > 0 && (
                  <div className="space-y-1.5">
                    {settingsState.extraKeys.map((item) => (
                      <div
                        key={item.label}
                        className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-white/80 px-3 py-2 text-xs dark:border-white/12 dark:bg-white/6"
                      >
                        <div>
                          <span className="font-semibold text-slate-900 dark:text-white">
                            {item.label}
                          </span>
                          <span className="ml-2 font-mono text-[11px] text-emerald-700 dark:text-emerald-300">
                            {item.mask}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteExtraKey(item.label)}
                          aria-label={`Remove ${item.label}`}
                          className="rounded-lg p-1 text-slate-400 hover:bg-red-500/15 hover:text-red-400 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {extraRows.map((row, idx) => (
                  <div key={idx} className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                    <div className="sm:col-span-5">
                      <Input
                        value={row.label}
                        onChange={(e) =>
                          setExtraRows((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x)),
                          )
                        }
                        placeholder="Service Name (e.g., Google Maps)"
                      />
                    </div>
                    <div className="sm:col-span-6">
                      <Input
                        type="password"
                        value={row.value}
                        onChange={(e) =>
                          setExtraRows((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, value: e.target.value } : x)),
                          )
                        }
                        placeholder="Paste API key value"
                        className="font-mono text-xs"
                      />
                    </div>
                    <div className="sm:col-span-1 flex items-center">
                      <button
                        type="button"
                        onClick={() =>
                          setExtraRows((prev) => prev.filter((_, i) => i !== idx))
                        }
                        aria-label="Discard row"
                        className="rounded-lg p-2 text-slate-400 hover:bg-red-500/15 hover:text-red-400 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          </div>

          {/* Privacy Guardrails Disclosure */}
          <Card className="border border-emerald-500/25 bg-emerald-500/6 space-y-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-emerald-600 dark:text-emerald-300" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Strict AI Privacy &amp; PII Masking Guardrails Active
              </h3>
            </div>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              Your name, phone number, email address, saved API keys, and platform owner details are{' '}
              <strong>never printed publicly</strong> and are <strong>masked server-side</strong> (
              <code>[REDACTED_PHONE]</code>, <code>[REDACTED_EMAIL]</code>,{' '}
              <code>[REDACTED_KEY]</code>) before any message reaches the Groq LLM. Requests asking for owner or user contact information are blocked automatically.
            </p>
          </Card>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl border border-red-400/35 bg-red-950/60 px-4 py-2.5 text-xs font-medium text-red-200"
            >
              {errorMsg}
            </div>
          )}

          {savedNotice && (
            <div
              data-testid="settings-saved-notice"
              className="flex items-center gap-2 rounded-xl border border-emerald-400/35 bg-emerald-950/50 px-4 py-2.5 text-xs font-semibold text-emerald-200"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-300" />
              <span>{savedNotice}</span>
            </div>
          )}

          <div className="flex justify-start">
            <Button type="submit" disabled={saving}>
              <Save className="h-4 w-4" />
              <span>{saving ? 'Saving Settings...' : 'Save Settings & API Vault'}</span>
            </Button>
          </div>

          {/* Admin Shared Platform Groq Key Panel */}
          {settingsState?.isAdmin && (
            <Card
              data-testid="admin-groq-card"
              className="space-y-4 border border-amber-500/30 bg-amber-500/6"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-5 w-5 text-amber-500" />
                  <div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      Admin Access · Shared Platform Groq Key
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      Grant free-hand DermaAI Assistant access to all users and public visitors using your shared Groq limits — no user API key entry required.
                    </p>
                  </div>
                </div>
                <Badge variant={settingsState.sharedAiAvailable ? 'low' : 'neutral'}>
                  {settingsState.sharedAiAvailable ? 'Shared AI Live' : 'Shared AI Off'}
                </Badge>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/25 bg-white/60 px-3.5 py-2.5 dark:bg-white/6">
                <label className="flex items-center gap-2.5 text-xs font-semibold text-slate-900 dark:text-white cursor-pointer">
                  <input
                    type="checkbox"
                    checked={adminSharedEnabled}
                    onChange={(e) => setAdminSharedEnabled(e.target.checked)}
                    className="h-4 w-4 rounded accent-teal-600"
                  />
                  <span>Enable Admin Shared Groq Key for all users &amp; website chat</span>
                </label>

                {settingsState.adminGroqMask && (
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                      Platform Key: {settingsState.adminGroqMask}
                    </span>
                    <button
                      type="button"
                      onClick={handleClearAdminGroq}
                      disabled={adminSaving}
                      className="text-[11px] font-semibold text-red-500 hover:underline cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                )}
              </div>

              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
                <div className="relative flex-1">
                  <Input
                    id="admin-groq-key"
                    type={showAdminGroq ? 'text' : 'password'}
                    value={adminGroqInput}
                    onChange={(e) => setAdminGroqInput(e.target.value)}
                    placeholder={
                      settingsState.adminGroqMask
                        ? 'Enter new gsk_... key to update shared Admin key'
                        : 'gsk_xxxxxxxxxxxxxxxxxxxxxxxx (Admin Shared Key)'
                    }
                    className="pr-10 font-mono text-xs"
                    autoComplete="off"
                  />
                  <button
                    type="button"
                    aria-label={showAdminGroq ? 'Hide Admin Groq key' : 'Show Admin Groq key'}
                    onClick={() => setShowAdminGroq((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                  >
                    {showAdminGroq ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>

                <Button
                  type="button"
                  onClick={handleSaveAdminGroq}
                  disabled={adminSaving}
                  data-testid="save-admin-groq-btn"
                >
                  <Save className="h-4 w-4" />
                  <span>{adminSaving ? 'Updating Shared Key...' : 'Save Admin Shared Key'}</span>
                </Button>
              </div>
            </Card>
          )}
        </form>
      )}
    </div>
  )
}
