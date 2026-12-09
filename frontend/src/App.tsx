import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { AppShell } from '@/components/layout/AppShell'
import { DashboardRobotChat } from '@/components/chat/DashboardRobotChat'
import { MotionSection } from '@/components/motion/ReactBitsCards'
import { getUpcomingAppointments } from '@/lib/calendar'
import { signOutUser, subscribeToAuth } from '@/lib/firebase'
import { useThemeMode } from '@/lib/theme'
import {
  ensureUserProfile,
  listPrescriptions,
  listSavedDoctors,
  listScans,
  loadUserSettings,
} from '@/lib/vaultStore'
import { AuthActionPage } from '@/pages/AuthActionPage'
import { CalendarPage } from '@/pages/CalendarPage'
import { DashboardPage } from '@/pages/DashboardPage'
import { DermatologistPage } from '@/pages/DermatologistPage'
import { HistoryVaultPage } from '@/pages/HistoryVaultPage'
import { LegalPage } from '@/pages/LegalPage'
import { LoginPage } from '@/pages/LoginPage'
import { ModelInfoPage } from '@/pages/ModelInfoPage'
import { SettingsPage } from '@/pages/SettingsPage'
import type {
  AppUser,
  LangCode,
  NavTab,
  PrescriptionRecord,
  SavedDoctorRecord,
  ScanRecord,
} from '@/types/app'

const LANG_STORAGE_KEY = 'dermaai:lang'

function readInitialLang(): LangCode {
  try {
    const saved = localStorage.getItem(LANG_STORAGE_KEY)
    if (saved === 'en' || saved === 'hi' || saved === 'kn') {
      return saved
    }
  } catch {
    // Ignore storage read errors
  }
  return 'en'
}

interface AuthActionRouteState {
  mode: 'resetPassword' | 'verifyEmail' | 'requestReset'
  oobCode: string
  prefillEmail?: string
}

function readInitialAuthAction(): AuthActionRouteState | null {
  if (typeof window === 'undefined') return null
  const params = new URLSearchParams(window.location.search)
  const mode = params.get('mode')
  const oobCode = params.get('oobCode') || ''
  if (mode === 'resetPassword' && oobCode) {
    return { mode: 'resetPassword', oobCode }
  }
  if (mode === 'verifyEmail' && oobCode) {
    return { mode: 'verifyEmail', oobCode }
  }
  if (window.location.pathname === '/auth/action') {
    return { mode: 'requestReset', oobCode: '' }
  }
  return null
}

function readInitialResetNotice(): string {
  if (typeof window === 'undefined') return ''
  const params = new URLSearchParams(window.location.search)
  if (params.get('reset') === 'complete') {
    return 'Password updated! Sign in with your new password below.'
  }
  return ''
}

function readInitialLegalDoc(): 'privacy' | 'terms' | null {
  if (typeof window === 'undefined') return null
  if (window.location.pathname === '/privacy') return 'privacy'
  if (window.location.pathname === '/terms') return 'terms'
  return null
}

export function App() {
  const [user, setUser] = useState<AppUser | null>(null)
  const [authReady, setAuthReady] = useState(false)
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard')
  const [lang, setLang] = useState<LangCode>(readInitialLang)
  const [theme, toggleTheme, setThemeMode] = useThemeMode()
  const [legalDoc, setLegalDoc] = useState<'privacy' | 'terms' | null>(readInitialLegalDoc)
  const [authAction, setAuthAction] = useState<AuthActionRouteState | null>(readInitialAuthAction)
  const [loginPrefillEmail, setLoginPrefillEmail] = useState('')
  const [loginNotice, setLoginNotice] = useState(readInitialResetNotice)
  const [viewingHome, setViewingHome] = useState(false)
  const [settingsVersion, setSettingsVersion] = useState(0)
  const [robotOpen, setRobotOpen] = useState(false)
  const [externalDocSearch, setExternalDocSearch] = useState<{
    city: string
    radiusKm: number
    nonce: number
  } | null>(null)
  const [compareNonce, setCompareNonce] = useState(0)

  const [scans, setScans] = useState<ScanRecord[]>([])
  const [prescriptions, setPrescriptions] = useState<PrescriptionRecord[]>([])
  const [savedDoctors, setSavedDoctors] = useState<SavedDoctorRecord[]>([])
  const [adminUid, setAdminUid] = useState<string | null>(null)
  const isAdmin = Boolean(user && !user.isDemo && adminUid === user.uid)
  const effectiveTab: NavTab = activeTab === 'settings' && !isAdmin ? 'dashboard' : activeTab

  const handleLangChange = (next: LangCode) => {
    setLang(next)
    try {
      localStorage.setItem(LANG_STORAGE_KEY, next)
    } catch {
      // Ignore storage write errors
    }
  }

  useEffect(() => {
    const unsubscribe = subscribeToAuth((fbUser) => {
      setUser((prev) => {
        if (fbUser) return fbUser
        if (prev?.isDemo) return prev
        return null
      })
      setAuthReady(true)
    })
    return unsubscribe
  }, [])

  useEffect(() => {
    if (!user) return

    let cancelled = false

    const hydrateVault = async () => {
      await ensureUserProfile(user).catch(() => {})
      const [loadedScans, loadedRx, loadedDocs, loadedSettings] = await Promise.all([
        listScans(user).catch(() => [] as ScanRecord[]),
        listPrescriptions(user).catch(() => [] as PrescriptionRecord[]),
        listSavedDoctors(user).catch(() => [] as SavedDoctorRecord[]),
        user.isDemo ? Promise.resolve(null) : loadUserSettings(user).catch(() => null),
      ])
      if (cancelled) return
      setScans(loadedScans)
      setPrescriptions(loadedRx)
      setSavedDoctors(loadedDocs)
      setAdminUid(!user.isDemo && loadedSettings?.isAdmin ? user.uid : null)
    }

    hydrateVault()
    return () => {
      cancelled = true
    }
  }, [user])

  const handleSignOut = async () => {
    await signOutUser().catch(() => {})
    setUser(null)
    setAdminUid(null)
    setViewingHome(false)
    setScans([])
    setPrescriptions([])
    setSavedDoctors([])
    setActiveTab('dashboard')
  }

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#eef6f5] text-slate-900 dark:bg-[#061314] dark:text-slate-100">
        <div className="glass-panel flex items-center gap-3 rounded-2xl px-5 py-3 shadow-sm">
          <Loader2 className="h-5 w-5 animate-spin text-teal-700 dark:text-teal-300" aria-hidden="true" />
          <span className="text-sm font-semibold">Loading DermaAI...</span>
        </div>
      </div>
    )
  }

  const enterGuestPreview = () => {
    setLegalDoc(null)
    setAuthAction(null)
    setViewingHome(false)
    setUser((prev) =>
      prev ?? {
        uid: 'demo-local-patient',
        displayName: 'Guest Patient',
        email: 'guest@dermaai.local',
        photoURL: '',
        isDemo: true,
      },
    )
  }

  const robotWidget = (
    <DashboardRobotChat
      open={robotOpen}
      onOpenChange={setRobotOpen}
      user={user}
      activeTab={effectiveTab}
      lang={lang}
      theme={theme}
      scans={scans}
      prescriptions={prescriptions}
      savedDoctors={savedDoctors}
      isAdmin={isAdmin}
      settingsVersion={settingsVersion}
      onNavigateTab={(tab) => {
        if (!user) return
        if (tab === 'settings' && (!isAdmin || user.isDemo)) return
        setViewingHome(false)
        setActiveTab(tab)
      }}
      onSearchDermatologists={(city, radiusKm) => {
        if (!user) return
        setViewingHome(false)
        setExternalDocSearch({ city, radiusKm, nonce: Date.now() })
        setActiveTab('doctors')
      }}
      onOpenFlareCompare={() => {
        if (!user) return
        setViewingHome(false)
        setCompareNonce((n) => n + 1)
        setActiveTab('history')
      }}
      onSetTheme={setThemeMode}
      onSetLang={handleLangChange}
      onPrescriptionSaved={(rx) => setPrescriptions((prev) => [rx, ...prev])}
      onEnterPreview={enterGuestPreview}
      onOpenAuth={() => {
        setLegalDoc(null)
        setAuthAction(null)
        if (user?.isDemo) {
          setUser(null)
        } else if (user) {
          setViewingHome(true)
        }
        window.setTimeout(() => {
          document.getElementById('vault-auth')?.scrollIntoView({ behavior: 'smooth' })
        }, 60)
      }}
      onOpenResetPage={() => {
        setLegalDoc(null)
        setAuthAction({ mode: 'requestReset', oobCode: '', prefillEmail: '' })
      }}
      onOpenLegal={(doc) => {
        setAuthAction(null)
        setLegalDoc(doc)
        window.history.replaceState({}, '', doc === 'privacy' ? '/privacy' : '/terms')
      }}
    />
  )

  if (legalDoc) {
    return (
      <>
        <LegalPage
          doc={legalDoc}
          theme={theme}
          onToggleTheme={toggleTheme}
          onBackHome={() => {
            setLegalDoc(null)
            window.history.replaceState({}, '', '/')
          }}
        />
        {robotWidget}
      </>
    )
  }

  if (authAction) {
    return (
      <>
        <AuthActionPage
          initialMode={authAction.mode}
          initialOobCode={authAction.oobCode}
          initialEmail={authAction.prefillEmail || ''}
          lang={lang}
          onLangChange={handleLangChange}
          theme={theme}
          onToggleTheme={toggleTheme}
          onBackToLogin={(prefillEmail, notice) => {
            if (prefillEmail) setLoginPrefillEmail(prefillEmail)
            if (notice) setLoginNotice(notice)
            setAuthAction(null)
            if (window.location.pathname === '/auth/action' || window.location.search.includes('oobCode=')) {
              window.history.replaceState({}, '', '/')
            }
          }}
        />
        {robotWidget}
      </>
    )
  }

  if (!user || viewingHome) {
    return (
      <>
        <LoginPage
          onLoginSuccess={(loggedInUser) => {
            setUser(loggedInUser)
            setViewingHome(false)
          }}
          onOpenResetPage={(email) => {
            setAuthAction({ mode: 'requestReset', oobCode: '', prefillEmail: email || '' })
          }}
          onOpenLegal={(doc) => {
            setLegalDoc(doc)
            window.history.replaceState({}, '', doc === 'privacy' ? '/privacy' : '/terms')
          }}
          initialEmail={loginPrefillEmail}
          initialNotice={loginNotice}
          signedInUser={user && !user.isDemo ? user : null}
          onReturnToDashboard={() => setViewingHome(false)}
          onSignOut={handleSignOut}
          lang={lang}
          onLangChange={handleLangChange}
          theme={theme}
          onToggleTheme={toggleTheme}
        />
        {robotWidget}
      </>
    )
  }

  return (
    <>
      <AppShell
        user={user}
        isAdmin={isAdmin}
        activeTab={effectiveTab}
        onTabChange={(tab) => {
          if (tab === 'settings' && !isAdmin) {
            setActiveTab('dashboard')
            return
          }
          setActiveTab(tab)
        }}
        lang={lang}
        onLangChange={handleLangChange}
        theme={theme}
        onToggleTheme={toggleTheme}
        onSignOut={handleSignOut}
        scanCount={scans.length}
        rxCount={prescriptions.length}
        upcomingCount={getUpcomingAppointments(prescriptions).length}
      >
        <MotionSection sectionKey={effectiveTab}>
          {effectiveTab === 'dashboard' && (
            <DashboardPage
              user={user}
              lang={lang}
              scans={scans}
              prescriptions={prescriptions}
              doctorsCount={savedDoctors.length}
              onScanSaved={(scan) => setScans((prev) => [scan, ...prev])}
              onOpenDoctors={(_suggestedCity?: string) => setActiveTab('doctors')}
              onOpenHistory={() => setActiveTab('history')}
              onOpenCalendar={() => setActiveTab('calendar')}
              onBackHome={() => {
                if (user.isDemo) {
                  setUser(null)
                } else {
                  setViewingHome(true)
                }
              }}
            />
          )}

          {effectiveTab === 'doctors' && (
            <DermatologistPage
              user={user}
              lang={lang}
              savedDoctors={savedDoctors}
              onDoctorSaved={(doc) =>
                setSavedDoctors((prev) => [doc, ...prev.filter((d) => d.name !== doc.name)])
              }
              onDoctorRemoved={(id) =>
                setSavedDoctors((prev) => prev.filter((d) => d.id !== id))
              }
              externalSearchRequest={externalDocSearch}
              onBackDashboard={() => setActiveTab('dashboard')}
            />
          )}

          {effectiveTab === 'history' && (
            <HistoryVaultPage
              key={`history-${compareNonce}`}
              user={user}
              lang={lang}
              scans={scans}
              prescriptions={prescriptions}
              onScanDeleted={(id) => setScans((prev) => prev.filter((s) => s.id !== id))}
              onPrescriptionSaved={(rx) => setPrescriptions((prev) => [rx, ...prev])}
              onPrescriptionUpdated={(updated) =>
                setPrescriptions((prev) => prev.map((p) => (p.id === updated.id ? updated : p)))
              }
              onPrescriptionDeleted={(id) =>
                setPrescriptions((prev) => prev.filter((p) => p.id !== id))
              }
              initialCompareOpen={compareNonce > 0}
              onBackDashboard={() => setActiveTab('dashboard')}
              onOpenDoctors={() => setActiveTab('doctors')}
            />
          )}

          {effectiveTab === 'calendar' && (
            <CalendarPage
              user={user}
              lang={lang}
              prescriptions={prescriptions}
              savedDoctors={savedDoctors}
              onPrescriptionSaved={(rx) => setPrescriptions((prev) => [rx, ...prev])}
              onPrescriptionUpdated={(updated) =>
                setPrescriptions((prev) => prev.map((p) => (p.id === updated.id ? updated : p)))
              }
              onPrescriptionDeleted={(id) =>
                setPrescriptions((prev) => prev.filter((p) => p.id !== id))
              }
              onOpenDoctors={() => setActiveTab('doctors')}
              onOpenHistory={() => setActiveTab('history')}
              onBackDashboard={() => setActiveTab('dashboard')}
            />
          )}

          {effectiveTab === 'model' && (
            <ModelInfoPage
              lang={lang}
              onBackDashboard={() => setActiveTab('dashboard')}
            />
          )}

          {effectiveTab === 'settings' && isAdmin && (
            <SettingsPage
              user={user}
              lang={lang}
              onOpenRobotChat={() => setRobotOpen(true)}
              onBackDashboard={() => setActiveTab('dashboard')}
              onSettingsUpdated={() => setSettingsVersion((v) => v + 1)}
            />
          )}
        </MotionSection>
      </AppShell>
      {robotWidget}
    </>
  )
}

export default App
