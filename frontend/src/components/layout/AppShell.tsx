import { useEffect, useRef, useState } from 'react'
import type { ReactNode, TouchEvent } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import gsap from 'gsap'
import {
  CalendarClock,
  Cpu,
  FolderHeart,
  LogOut,
  MapPin,
  MoreVertical,
  ScanLine,
  Settings,
  X,
} from 'lucide-react'
import { DermalBackdrop } from '@/components/three/DermalBackdrop'
import { ThemeToggleButton } from '@/components/motion/ReactBitsCards'
import { Badge, Button } from '@/components/ui/primitives'
import type { ThemeMode } from '@/lib/theme'
import { cn } from '@/lib/utils'
import type { AppUser, LangCode, NavTab } from '@/types/app'

interface AppShellProps {
  user: AppUser
  isAdmin?: boolean
  activeTab: NavTab
  onTabChange: (tab: NavTab) => void
  lang: LangCode
  onLangChange: (l: LangCode) => void
  theme: ThemeMode
  onToggleTheme: () => void
  onSignOut: () => void
  scanCount: number
  rxCount: number
  upcomingCount?: number
  children: ReactNode
}

const NAV_COPY: Record<
  LangCode,
  {
    menuLabel: string
    closeLabel: string
    dashboard: string
    doctors: string
    history: string
    calendar: string
    model: string
    settings: string
    signOut: string
    demoMode: string
    cloudSync: string
    disclaimer: string
    scansLabel: string
    rxLabel: string
  }
> = {
  en: {
    menuLabel: 'Open navigation menu',
    closeLabel: 'Close navigation menu',
    dashboard: 'Dashboard & Skin Scan',
    doctors: 'Dermatologist & Map Finder',
    history: 'History & Flare Vault',
    calendar: 'Follow-Up & Calendar',
    model: 'Model Info & Safety',
    settings: 'Settings & API Vault',
    signOut: 'Sign Out',
    demoMode: 'Local Preview',
    cloudSync: 'Cloud Sync',
    disclaimer:
      'Educational AI triage only — not a medical diagnosis. Always consult a qualified dermatologist.',
    scansLabel: 'Scans',
    rxLabel: 'Prescriptions',
  },
  hi: {
    menuLabel: 'नेविगेशन मेनू खोलें',
    closeLabel: 'नेविगेशन मेनू बंद करें',
    dashboard: 'डैशबोर्ड और त्वचा स्कैन',
    doctors: 'त्वचा विशेषज्ञ और मानचित्र खोजें',
    history: 'इतिहास और दवा वॉल्ट',
    calendar: 'फॉलो-अप और कैलेंडर',
    model: 'मॉडल जानकारी और सुरक्षा',
    settings: 'सेटिंग्स और API वॉल्ट',
    signOut: 'साइन आउट',
    demoMode: 'लोकल प्रीव्यू',
    cloudSync: 'क्लाउड सिंक',
    disclaimer:
      'यह केवल शैक्षिक AI ट्रायेज है — चिकित्सा निदान नहीं। कृपया त्वचा विशेषज्ञ से सलाह लें।',
    scansLabel: 'स्कैन',
    rxLabel: 'पर्चे',
  },
  kn: {
    menuLabel: 'ನ್ಯಾವಿಗೇಷನ್ ಮೆನು ತೆರೆಯಿರಿ',
    closeLabel: 'ನ್ಯಾವಿಗೇಷನ್ ಮೆನು ಮುಚ್ಚಿ',
    dashboard: 'ಡ್ಯಾಶ್‌ಬೋರ್ಡ್ ಮತ್ತು ಚರ್ಮ ಸ್ಕ್ಯಾನ್',
    doctors: 'ಚರ್ಮ ತಜ್ಞರು ಮತ್ತು ನಕ್ಷೆ ಹುಡುಕಿ',
    history: 'ಇತಿಹಾಸ ಮತ್ತು ಔಷಧ ವಾಲ್ಟ್',
    calendar: 'ಫಾಲೋ-ಅಪ್ ಮತ್ತು ಕ್ಯಾಲೆಂಡರ್',
    model: 'ಮಾಡೆಲ್ ಮಾಹಿತಿ ಮತ್ತು ಸುರಕ್ಷತೆ',
    settings: 'ಸೆಟ್ಟಿಂಗ್‌ಗಳು ಮತ್ತು API ವಾಲ್ಟ್',
    signOut: 'ಸೈನ್ ಔಟ್',
    demoMode: 'ಸ್ಥಳೀಯ ಪೂರ್ವವೀಕ್ಷಣೆ',
    cloudSync: 'ಕ್ಲೌಡ್ ಸಿಂಕ್',
    disclaimer:
      'ಇದು ಶೈಕ್ಷಣಿಕ AI ಟ್ರಯಾಜ್ ಮಾತ್ರ — ವೈದ್ಯಕೀಯ ರೋಗನಿರ್ಣಯವಲ್ಲ. ದಯವಿಟ್ಟು ಚರ್ಮರೋಗ ತಜ್ಞರನ್ನು ಸಂಪರ್ಕಿಸಿ.',
    scansLabel: 'ಸ್ಕ್ಯಾನ್‌ಗಳು',
    rxLabel: 'ಔಷಧ ಚೀಟಿ',
  },
}

const LANG_OPTIONS: { code: LangCode; label: string }[] = [
  { code: 'en', label: 'EN' },
  { code: 'hi', label: 'HI' },
  { code: 'kn', label: 'KN' },
]

function getInitials(name: string): string {
  const cleaned = name.replace(/[^A-Za-z0-9\s]/g, ' ').trim()
  const parts = cleaned.split(/\s+/).filter(Boolean)
  if (parts.length === 0) return 'DA'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
}

export function AppShell({
  user,
  isAdmin = false,
  activeTab,
  onTabChange,
  lang,
  onLangChange,
  theme,
  onToggleTheme,
  onSignOut,
  scanCount,
  rxCount,
  upcomingCount = 0,
  children,
}: AppShellProps) {
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [avatarBroken, setAvatarBroken] = useState(false)
  const drawerPanelRef = useRef<HTMLElement | null>(null)
  const touchStartRef = useRef<{ x: number; y: number } | null>(null)
  const prefersReduced = useReducedMotion()

  const copy = NAV_COPY[lang]

  // GSAP slide-in entrance when drawer opens
  useEffect(() => {
    if (!drawerOpen || !drawerPanelRef.current) return
    const node = drawerPanelRef.current
    const ctx = gsap.context(() => {
      if (prefersReduced) {
        gsap.fromTo(node, { opacity: 0 }, { opacity: 1, duration: 0.16, ease: 'power1.out' })
      } else {
        gsap.fromTo(
          node,
          { x: -320, opacity: 0.9 },
          { x: 0, opacity: 1, duration: 0.32, ease: 'power3.out', clearProps: 'transform' },
        )
      }
    }, drawerPanelRef)

    return () => ctx.revert()
  }, [drawerOpen, prefersReduced])

  // Escape key closes drawer
  useEffect(() => {
    if (!drawerOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDrawerOpen(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [drawerOpen])

  const handleTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    const touch = e.touches[0]
    if (!touch) return
    touchStartRef.current = { x: touch.clientX, y: touch.clientY }
  }

  const handleTouchEnd = (e: TouchEvent<HTMLDivElement>) => {
    const start = touchStartRef.current
    const touch = e.changedTouches[0]
    touchStartRef.current = null
    if (!start || !touch) return

    const dx = touch.clientX - start.x
    const dy = touch.clientY - start.y
    const mostlyHorizontal = Math.abs(dx) > Math.abs(dy) * 1.2

    if (!drawerOpen && start.x < 40 && dx > 55 && mostlyHorizontal) {
      setDrawerOpen(true)
    } else if (drawerOpen && dx < -55 && mostlyHorizontal) {
      setDrawerOpen(false)
    }
  }

  const canAccessSettings = Boolean(isAdmin) && !user.isDemo

  const navItems: {
    id: NavTab
    step: string
    label: string
    icon: typeof ScanLine
    badge?: number
  }[] = [
    { id: 'dashboard', step: '01', label: copy.dashboard, icon: ScanLine },
    { id: 'doctors', step: '02', label: copy.doctors, icon: MapPin },
    { id: 'history', step: '03', label: copy.history, icon: FolderHeart, badge: rxCount },
    { id: 'calendar', step: '04', label: copy.calendar, icon: CalendarClock, badge: upcomingCount },
    { id: 'model', step: '05', label: copy.model, icon: Cpu },
    ...(canAccessSettings
      ? [{ id: 'settings' as NavTab, step: '06', label: copy.settings, icon: Settings }]
      : []),
  ]

  const activeNav = navItems.find((item) => item.id === activeTab) ?? navItems[0]

  const selectTab = (tab: NavTab) => {
    onTabChange(tab)
    setDrawerOpen(false)
  }

  const showAvatarImg = Boolean(user.photoURL) && !avatarBroken

  return (
    <div
      className="relative min-h-screen w-full overflow-x-hidden"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      <DermalBackdrop variant="ambient" theme={theme} />

      {/* Sticky Glass Topbar */}
      <header className="no-print sticky top-0 z-30 border-b border-teal-900/12 bg-white/80 backdrop-blur-xl transition-colors duration-300 dark:border-white/12 dark:bg-[#030709]/80">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-1.5 px-2.5 py-2.5 sm:gap-3 sm:px-6 sm:py-3">
          <div className="flex min-w-0 items-center gap-1.5 sm:gap-2.5">
            <button
              type="button"
              data-testid="menu-dots-btn"
              aria-label={copy.menuLabel}
              aria-expanded={drawerOpen}
              onClick={() => setDrawerOpen((prev) => !prev)}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-teal-900/15 bg-white/90 text-slate-800 shadow-xs transition-colors hover:bg-teal-50 sm:h-11 sm:w-11 dark:border-white/15 dark:bg-white/10 dark:text-white dark:hover:bg-white/18 cursor-pointer"
            >
              <MoreVertical className="h-5 w-5 text-teal-800 dark:text-teal-300" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => selectTab('dashboard')}
              className="flex shrink-0 items-center gap-2 rounded-xl px-1 py-1 text-left transition-opacity hover:opacity-90 sm:gap-2.5 sm:px-1.5 cursor-pointer"
            >
              <img
                src="/dermaai-mark.png"
                alt="DermaAI emblem"
                className="h-8 w-8 shrink-0 rounded-xl object-cover shadow-md shadow-teal-950/25 ring-1 ring-teal-400/35 sm:h-9 sm:w-9"
              />
              <div>
                <span className="block text-sm font-bold leading-tight text-slate-900 sm:text-base dark:text-white">
                  DermaAI
                </span>
                <span className="hidden text-[11px] font-medium text-teal-700 dark:text-teal-300 sm:block">
                  Clinical Skin Triage
                </span>
              </div>
            </button>

            <div
              className="hidden sm:inline-flex max-w-[180px] md:max-w-[260px] lg:max-w-xs items-center gap-2 rounded-full border border-teal-900/12 bg-teal-50/75 px-3 py-1 text-xs font-medium text-slate-700 dark:border-white/15 dark:bg-white/6 dark:text-slate-200"
              aria-label={`Current page: ${activeNav.label}`}
            >
              <span className="font-mono text-[11px] font-semibold text-teal-700 dark:text-teal-300">
                {activeNav.step}
              </span>
              <span className="h-1 w-1 shrink-0 rounded-full bg-teal-600 dark:bg-teal-400" aria-hidden="true" />
              <span className="truncate">{activeNav.label}</span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1 sm:gap-2.5">
            {/* Light / Dark Theme Toggle */}
            <ThemeToggleButton theme={theme} onToggle={onToggleTheme} />

            {/* Language Switcher */}
            <div
              className="flex items-center gap-0.5 rounded-full border border-teal-900/12 bg-white/90 p-0.5 sm:p-1 dark:border-white/15 dark:bg-white/8"
              role="group"
              aria-label="Language selection"
            >
              {LANG_OPTIONS.map((opt) => (
                <button
                  key={opt.code}
                  type="button"
                  onClick={() => onLangChange(opt.code)}
                  className={cn(
                    'min-h-[28px] rounded-full px-1.5 text-[11px] font-semibold transition-colors cursor-pointer sm:min-h-[30px] sm:px-2.5 sm:text-xs',
                    lang === opt.code
                      ? 'bg-gradient-to-r from-teal-700 to-emerald-600 text-white shadow-xs dark:from-teal-500 dark:to-emerald-500'
                      : 'text-slate-600 hover:bg-teal-50 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white',
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {/* Quick Profile Chip */}
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label={user.displayName}
              className="flex shrink-0 items-center gap-2 rounded-full border border-teal-900/12 bg-white/90 p-1 sm:py-1 sm:pl-1.5 sm:pr-3 text-left transition-colors hover:bg-teal-50/70 dark:border-white/15 dark:bg-white/10 dark:hover:bg-white/18 cursor-pointer"
            >
              {showAvatarImg ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName}
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarBroken(true)}
                  className="h-7 w-7 rounded-full object-cover"
                />
              ) : (
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br from-teal-600 to-emerald-600 text-xs font-bold text-white">
                  {getInitials(user.displayName)}
                </span>
              )}
              <span className="hidden max-w-[120px] truncate text-xs font-semibold text-slate-800 dark:text-white sm:inline">
                {user.displayName.split(' ')[0]}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="relative z-10 mx-auto max-w-6xl px-4 py-6 pb-24 sm:px-6 sm:py-8 sm:pb-24">{children}</main>

      {/* Swipe-out Left Drawer */}
      <AnimatePresence>
        {drawerOpen && (
          <div className="no-print fixed inset-0 z-50 flex">
            {/* Backdrop Scrim */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={() => setDrawerOpen(false)}
              className="fixed inset-0 bg-slate-950/35 backdrop-blur-[2px]"
              aria-hidden="true"
            />

            {/* Drawer Surface */}
            <aside
              ref={drawerPanelRef}
              data-testid="left-drawer"
              role="dialog"
              aria-modal="true"
              aria-label="Navigation menu"
              className="relative z-10 flex h-full w-[310px] max-w-[86vw] flex-col justify-between border-r border-teal-900/15 bg-white/95 p-5 text-slate-900 shadow-2xl backdrop-blur-2xl dark:border-white/15 dark:bg-transparent dark:bg-gradient-to-b dark:from-[#06080b]/96 dark:to-black/98 dark:text-slate-100"
            >
              <div className="space-y-5">
                {/* Drawer Header */}
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <img
                      src="/dermaai-mark.png"
                      alt="DermaAI emblem"
                      className="h-9 w-9 rounded-xl object-cover ring-1 ring-teal-400/35"
                    />
                    <span className="text-base font-bold text-slate-900 dark:text-white">DermaAI</span>
                  </div>
                  <button
                    type="button"
                    aria-label={copy.closeLabel}
                    onClick={() => setDrawerOpen(false)}
                    className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white cursor-pointer"
                  >
                    <X className="h-5 w-5" aria-hidden="true" />
                  </button>
                </div>

                {/* User Profile Card */}
                <div className="rounded-2xl border border-teal-900/12 bg-teal-50/70 p-4 dark:border-white/15 dark:bg-transparent dark:bg-gradient-to-br dark:from-white/10 dark:to-teal-950/40">
                  <div className="flex items-center gap-3">
                    {showAvatarImg ? (
                      <img
                        src={user.photoURL}
                        alt={user.displayName}
                        referrerPolicy="no-referrer"
                        onError={() => setAvatarBroken(true)}
                        className="h-12 w-12 rounded-full border border-teal-700/20 object-cover dark:border-teal-400/35"
                      />
                    ) : (
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-teal-600 to-emerald-600 text-sm font-bold text-white">
                        {getInitials(user.displayName)}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                        {user.displayName}
                      </p>
                      <p className="truncate text-xs text-slate-600 dark:text-slate-300">{user.email}</p>
                      <div className="mt-1.5">
                        <Badge variant={user.isDemo ? 'moderate' : 'default'}>
                          {user.isDemo ? copy.demoMode : copy.cloudSync}
                        </Badge>
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-2 border-t border-teal-900/10 pt-3 text-center dark:border-white/12">
                    <div className="rounded-xl bg-white/85 px-2 py-1.5 border border-teal-900/10 dark:bg-white/8 dark:border-white/10">
                      <p className="text-sm font-bold text-slate-900 dark:text-white">{scanCount}</p>
                      <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300">{copy.scansLabel}</p>
                    </div>
                    <div className="rounded-xl bg-white/85 px-2 py-1.5 border border-teal-900/10 dark:bg-white/8 dark:border-white/10">
                      <p className="text-sm font-bold text-slate-900 dark:text-white">{rxCount}</p>
                      <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300">{copy.rxLabel}</p>
                    </div>
                  </div>
                </div>

                {/* Navigation Links */}
                <nav aria-label="Primary navigation" className="space-y-1.5">
                  {navItems.map((item) => {
                    const Icon = item.icon
                    const isActive = activeTab === item.id
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => selectTab(item.id)}
                        aria-current={isActive ? 'page' : undefined}
                        className={cn(
                          'flex min-h-[48px] w-full items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-left text-sm font-semibold transition-all cursor-pointer',
                          isActive
                            ? 'bg-gradient-to-r from-teal-700 to-emerald-600 text-white shadow-md dark:from-teal-600 dark:to-emerald-600'
                            : 'text-slate-700 hover:bg-teal-50 hover:text-slate-900 dark:text-slate-200 dark:hover:bg-white/10 dark:hover:text-white',
                        )}
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          <span
                            aria-hidden="true"
                            className={cn(
                              'font-mono text-[11px] font-semibold tabular-nums',
                              isActive ? 'text-teal-100' : 'text-slate-400 dark:text-slate-500',
                            )}
                          >
                            {item.step}
                          </span>
                          <Icon
                            className={cn(
                              'h-5 w-5 shrink-0',
                              isActive ? 'text-white' : 'text-teal-700 dark:text-teal-300',
                            )}
                            aria-hidden="true"
                          />
                          <span className="truncate">{item.label}</span>
                        </span>
                        {typeof item.badge === 'number' && item.badge > 0 && (
                          <span
                            className={cn(
                              'rounded-full px-2 py-0.5 text-xs font-bold',
                              isActive
                                ? 'bg-white/20 text-white'
                                : 'bg-teal-100 text-teal-800 dark:bg-teal-500/20 dark:text-teal-200',
                            )}
                          >
                            {item.badge}
                          </span>
                        )}
                      </button>
                    )
                  })}
                </nav>
              </div>

              {/* Bottom Sign Out & Safety Note */}
              <div className="space-y-3 border-t border-slate-200 pt-4 dark:border-white/12">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setDrawerOpen(false)
                    onSignOut()
                  }}
                  className="min-h-[44px] w-full justify-start hover:border-red-300 hover:bg-red-50 hover:text-red-700 dark:hover:border-red-400/40 dark:hover:bg-red-500/20 dark:hover:text-red-200"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  <span>{copy.signOut}</span>
                </Button>
                <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">{copy.disclaimer}</p>
              </div>
            </aside>
          </div>
        )}
      </AnimatePresence>
    </div>
  )
}
