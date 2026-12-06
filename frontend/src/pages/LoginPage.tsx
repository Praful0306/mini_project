import { useEffect, useRef, useState } from 'react'
import gsap from 'gsap'
import {
  AlertCircle,
  ArrowRight,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  Cpu,
  FolderHeart,
  Loader2,
  Mail,
  MapPin,
  Phone,
  ScanLine,
  ShieldAlert,
  Sparkles,
} from 'lucide-react'
import { DermalBackdrop } from '@/components/three/DermalBackdrop'
import { BlurRevealText, SpotlightCard, ThemeToggleButton } from '@/components/motion/ReactBitsCards'
import {
  PasswordInput,
  PasswordStrengthMeter,
} from '@/components/ui/PasswordStrengthMeter'
import { evaluatePasswordStrength } from '@/lib/passwordStrength'
import { Button, Input } from '@/components/ui/primitives'
import {
  clearPhoneRecaptcha,
  confirmPhoneOtp,
  isFirebaseConfigured,
  registerWithEmailPassword,
  signInWithApple,
  signInWithEmailPassword,
  signInWithGoogle,
  startPhoneSignIn,
  type ConfirmationResult,
} from '@/lib/firebase'
import type { ThemeMode } from '@/lib/theme'
import { cn } from '@/lib/utils'
import type { AppUser, LangCode } from '@/types/app'

interface LoginPageProps {
  onLoginSuccess: (user: AppUser) => void
  onOpenResetPage: (email?: string) => void
  onOpenLegal?: (doc: 'privacy' | 'terms') => void
  initialEmail?: string
  initialNotice?: string
  signedInUser?: AppUser | null
  onReturnToDashboard?: () => void
  onSignOut?: () => void
  lang: LangCode
  onLangChange: (l: LangCode) => void
  theme: ThemeMode
  onToggleTheme: () => void
}

interface ExperienceItem {
  step: string
  title: string
  desc: string
  tag: string
}

const LOGIN_COPY: Record<
  LangCode,
  {
    badge: string
    headlinePrefix: string
    headlineAccent: string
    headlineSuffix: string
    subhead: string
    heroCaption: string
    heroTelemetry: string
    cardTitle: string
    cardDesc: string
    googleCta: string
    signingIn: string
    previewNote: string
    previewCta: string
    privacyNote: string
    experiencesEyebrow: string
    experiencesTitle: string
    experiences: ExperienceItem[]
    craftEyebrow: string
    craftTitle: string
    craftDesc: string
    craftNote: string
    craftCta: string
  }
> = {
  en: {
    badge: 'Not a medical diagnosis — Educational AI Triage',
    headlinePrefix: 'Calm, ',
    headlineAccent: 'clinical',
    headlineSuffix: ' skin triage in seconds.',
    subhead:
      'Upload or capture a clear skin photo for 9-class educational screening, find nearby dermatology clinics, and keep prescriptions organized in one private vault.',
    heroCaption: 'Optical Dermoscopy · 9-Class Triage AI',
    heroTelemetry: 'Grad-CAM Visual Attention',
    cardTitle: 'Sign in to your DermaAI Vault',
    cardDesc: 'Sync your scan history, saved dermatologists, and medication records securely.',
    googleCta: 'Continue with Google',
    signingIn: 'Connecting to Google...',
    previewNote:
      'Firebase project keys are not yet set in .env.local — you can preview the full dashboard right now in Local Preview Mode.',
    previewCta: 'Preview Dashboard (Local Mode)',
    privacyNote: 'Private per-patient vault · No mandatory GPS gate before scanning',
    experiencesEyebrow: 'Five-Part Clinical Architecture',
    experiencesTitle: 'Five Dedicated Clinical Experiences',
    experiences: [
      {
        step: '01',
        title: 'Instant Skin Spot Triage',
        desc: 'EfficientNet-B0 9-class screening with Lens Coach, urgency windows, triggers, and Grad-CAM heatmaps.',
        tag: 'AI Screening',
      },
      {
        step: '02',
        title: 'Dermatologist & Map Finder',
        desc: 'Strictly filtered dermatologists & dermatology-department hospitals matched by distance and radius map.',
        tag: 'Skin Clinics Only',
      },
      {
        step: '03',
        title: 'History & Flare Vault',
        desc: 'Side-by-side Same-Spot Flare Compare, scan timeline, and prescription medication outcome tracking.',
        tag: 'Encrypted Vault',
      },
      {
        step: '04',
        title: 'Follow-Up & Calendar Sync',
        desc: 'Set doctor check-up dates right at entry with 1-tap Google Calendar links and offline .ics reminders.',
        tag: 'Appointment Sync',
      },
      {
        step: '05',
        title: 'Open Clinical Transparency',
        desc: 'Inspect live validation accuracy, 9x9 confusion matrix, research basis, and safety limits.',
        tag: 'Model Audit',
      },
    ],
    craftEyebrow: 'Illustrative Clinical Continuity',
    craftTitle: 'Prepared for Specialist Follow-up',
    craftDesc:
      'Export a clean printable visit summary pairing your captured skin crop, Grad-CAM highlight, and noted symptoms so every dermatology consultation starts with clear context.',
    craftNote: 'Illustrative clinical environment & specialist showcase · Educational triage guidance only',
    craftCta: 'Open Sign-In Vault',
  },
  hi: {
    badge: 'चिकित्सा निदान नहीं — शैक्षिक AI ट्रायेज',
    headlinePrefix: 'सरल और विश्वसनीय ',
    headlineAccent: 'त्वचा AI',
    headlineSuffix: ' जांच, कुछ ही सेकंड में।',
    subhead:
      'स्पष्ट त्वचा फोटो से 9-श्रेणी शैक्षिक जांच करें, नजदीकी त्वचा विशेषज्ञ खोजें, और अपने पर्चे सुरक्षित वॉल्ट में सहेजें।',
    heroCaption: 'ऑप्टिकल डर्मोस्कोपी · 9-श्रेणी ट्रायेज AI',
    heroTelemetry: 'Grad-CAM विज़ुअल हीटमैप',
    cardTitle: 'अपने DermaAI वॉल्ट में साइन इन करें',
    cardDesc: 'अपना स्कैन इतिहास, सहेजे गए डॉक्टर और दवा रिकॉर्ड सुरक्षित रखें।',
    googleCta: 'Google के साथ जारी रखें',
    signingIn: 'Google से जुड़ रहा है...',
    previewNote:
      '.env.local में Firebase कुंजियाँ अभी सेट नहीं हैं — आप अभी लोकल प्रीव्यू मोड में पूरा डैशबोर्ड देख सकते हैं।',
    previewCta: 'डैशबोर्ड प्रीव्यू (लोकल मोड)',
    privacyNote: 'निजी रोगी वॉल्ट · स्कैन से पहले GPS अनिवार्य नहीं',
    experiencesEyebrow: 'पांच-चरणीय क्लिनिकल अनुभव',
    experiencesTitle: 'पांच समर्पित क्लिनिकल अनुभव',
    experiences: [
      {
        step: '01',
        title: 'त्वरित त्वचा स्पॉट ट्रायेज',
        desc: 'फोटो गुणवत्ता जांच, अर्जेंसी विंडो, ट्रिगर टैग और Grad-CAM हीटमैप के साथ 9-श्रेणी AI विश्लेषण।',
        tag: 'AI स्क्रीनिंग',
      },
      {
        step: '02',
        title: 'त्वचा विशेषज्ञ और मानचित्र खोजक',
        desc: 'दूरी के अनुसार केवल सत्यापित त्वचा विशेषज्ञ और डर्मेटोलॉजी अस्पताल देखें।',
        tag: 'डर्मेटोलॉजी मैप',
      },
      {
        step: '03',
        title: 'इतिहास और फ़्लेयर तुलना वॉल्ट',
        desc: 'दो स्कैन की साइड-बाई-साइड तुलना करें और दवाइयों का असर रिकॉर्ड करें।',
        tag: 'निजी वॉल्ट',
      },
      {
        step: '04',
        title: 'फॉलो-अप और कैलेंडर सिंक',
        desc: 'डॉक्टर की अगली जांच की तारीख सहेजें और Google Calendar व .ics रिमाइंडर पाएं।',
        tag: 'कैलेंडर रिमाइंडर',
      },
      {
        step: '05',
        title: 'पारदर्शी मॉडल सुरक्षा',
        desc: 'लाइव वैलिडेशन सटीकता, 9x9 कन्फ्यूजन मैट्रिक्स और क्लिनिकल सीमाएं देखें।',
        tag: 'मॉडल ऑडिट',
      },
    ],
    craftEyebrow: 'क्लिनिकल निरंतरता शोकेस',
    craftTitle: 'विशेषज्ञ परामर्श के लिए तैयार',
    craftDesc:
      'अपनी त्वचा फोटो, Grad-CAM हाइलाइट और लक्षण नोट्स का साफ प्रिंट करने योग्य सारांश तैयार करें ताकि डॉक्टर से परामर्श स्पष्ट संदर्भ के साथ शुरू हो।',
    craftNote: 'उदाहरणात्मक क्लिनिक और विशेषज्ञ शोकेस · केवल शैक्षिक ट्रायेज मार्गदर्शन',
    craftCta: 'साइन-इन वॉल्ट खोलें',
  },
  kn: {
    badge: 'ವೈದ್ಯಕೀಯ ರೋಗನಿರ್ಣಯವಲ್ಲ — ಶೈಕ್ಷಣಿಕ AI ಟ್ರಯಾಜ್',
    headlinePrefix: 'ಸರಳ ಮತ್ತು ಶಾಂತ ',
    headlineAccent: 'ಚರ್ಮ AI',
    headlineSuffix: ' ತಪಾಸಣೆ, ಕ್ಷಣಗಳಲ್ಲಿ.',
    subhead:
      'ಸ್ಪಷ್ಟ ಚರ್ಮದ ಫೋಟೋ ಮೂಲಕ 9-ವರ್ಗದ ಶೈಕ್ಷಣಿಕ ವಿಶ್ಲೇಷಣೆ ಪಡೆಯಿರಿ, ಹತ್ತಿರದ ಚರ್ಮರೋಗ ತಜ್ಞರನ್ನು ಹುಡುಕಿ ಮತ್ತು ಔಷಧ ಚೀಟಿಗಳನ್ನು ಸುರಕ್ಷಿತವಾಗಿ ಸಂಗ್ರಹಿಸಿ.',
    heroCaption: 'ಆಪ್ಟಿಕಲ್ ಡರ್ಮೋಸ್ಕೋಪಿ · 9-ವರ್ಗ ಟ್ರಯಾಜ್ AI',
    heroTelemetry: 'Grad-CAM ದೃಶ್ಯ ವಿಶ್ಲೇಷಣೆ',
    cardTitle: 'ನಿಮ್ಮ DermaAI ವಾಲ್ಟ್‌ಗೆ ಸೈನ್ ಇನ್ ಮಾಡಿ',
    cardDesc: 'ನಿಮ್ಮ ಸ್ಕ್ಯಾನ್ ಇತಿಹಾಸ, ಉಳಿಸಿದ ವೈದ್ಯರು ಮತ್ತು ಔಷಧ ದಾಖಲೆಗಳನ್ನು ಸುರಕ್ಷಿತವಾಗಿ ಸಿಂಕ್ ಮಾಡಿ.',
    googleCta: 'Google ಮೂಲಕ ಮುಂದುವರಿಸಿ',
    signingIn: 'Google ಗೆ ಸಂಪರ್ಕಿಸಲಾಗುತ್ತಿದೆ...',
    previewNote:
      '.env.local ನಲ್ಲಿ Firebase ಕೀಗಳನ್ನು ಇನ್ನೂ ಹೊಂದಿಸಲಾಗಿಲ್ಲ — ನೀವು ಈಗಲೇ ಸ್ಥಳೀಯ ಪೂರ್ವವೀಕ್ಷಣೆ ಮೋಡ್‌ನಲ್ಲಿ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್ ಬಳಸಬಹುದು.',
    previewCta: 'ಡ್ಯಾಶ್‌ಬೋರ್ಡ್ ಪೂರ್ವವೀಕ್ಷಣೆ (ಸ್ಥಳೀಯ ಮೋಡ್)',
    privacyNote: 'ಖಾಸಗಿ ರೋಗಿ ವಾಲ್ಟ್ · ಸ್ಕ್ಯಾನ್ ಮೊದಲು GPS ಕಡ್ಡಾಯವಲ್ಲ',
    experiencesEyebrow: 'ಐದು ಹಂತದ ಕ್ಲಿನಿಕಲ್ ವಿನ್ಯಾಸ',
    experiencesTitle: 'ಐದು ಸಮರ್ಪಿತ ಕ್ಲಿನಿಕಲ್ ಅನುಭವಗಳು',
    experiences: [
      {
        step: '01',
        title: 'ತ್ವರಿತ ಚರ್ಮ ತಪಾಸಣೆ',
        desc: 'ಲೆನ್ಸ್ ತರಬೇತಿ, ಟ್ರಿಗರ್‌ಗಳು ಮತ್ತು Grad-CAM ಹೀಟ್‌ಮ್ಯಾಪ್ ಸಹಿತ 9-ವರ್ಗದ AI ವಿಶ್ಲೇಷಣೆ.',
        tag: 'AI ತಪಾಸಣೆ',
      },
      {
        step: '02',
        title: 'ಚರ್ಮ ತಜ್ಞರು ಮತ್ತು ನಕ್ಷೆ ಹುಡುಕಾಟ',
        desc: 'ದೂರದ ಪ್ರಕಾರ ಕೇವಲ ಚರ್ಮರೋಗ ತಜ್ಞರು ಮತ್ತು ಡರ್ಮಟಾಲಜಿ ಆಸ್ಪತ್ರೆಗಳನ್ನು ಮಾತ್ರ ನೋಡಿ.',
        tag: 'ಚರ್ಮರೋಗ ನಕ್ಷೆ',
      },
      {
        step: '03',
        title: 'ಇತಿಹಾಸ ಮತ್ತು ಫ್ಲೇರ್ ಹೋಲಿಕೆ',
        desc: 'ಹಳೆಯ ಮತ್ತು ಹೊಸ ಸ್ಕ್ಯಾನ್‌ಗಳನ್ನು ಅಕ್ಕಪಕ್ಕದಲ್ಲಿ ಹೋಲಿಸಿ ಮತ್ತು ಔಷಧದ ಫಲಿತಾಂಶ ದಾಖಲಿಸಿ.',
        tag: 'ಖಾಸಗಿ ವಾಲ್ಟ್',
      },
      {
        step: '04',
        title: 'ಫಾಲೋ-ಅಪ್ ಮತ್ತು ಕ್ಯಾಲೆಂಡರ್ ಸಿಂಕ್',
        desc: 'ಮುಂದಿನ ವೈದ್ಯರ ಭೇಟಿ ದಿನಾಂಕವನ್ನು Google Calendar ಮತ್ತು .ics ಮೂಲಕ ಜ್ಞಾಪಿಸಿ.',
        tag: 'ಕ್ಯಾಲೆಂಡರ್ ಜ್ಞಾಪನೆ',
      },
      {
        step: '05',
        title: 'ಮುಕ್ತ ಮಾಡೆಲ್ ಪಾರದರ್ಶಕತೆ',
        desc: 'ನೇರ ಮೌಲ್ಯಮಾಪನ ನಿಖರತೆ, 9x9 ಕನ್‌ಫ್ಯೂಷನ್ ಮ್ಯಾಟ್ರಿಕ್ಸ್ ಮತ್ತು ಸುರಕ್ಷತಾ ಮಿತಿಗಳನ್ನು ವೀಕ್ಷಿಸಿ.',
        tag: 'ಮಾಡೆಲ್ ವಿವರ',
      },
    ],
    craftEyebrow: 'ಕ್ಲಿನಿಕಲ್ ಮುಂದುವರಿಕೆ ಪ್ರದರ್ಶನ',
    craftTitle: 'ತಜ್ಞರ ಸಮಾಲೋಚನೆಗೆ ಸಿದ್ಧವಾಗಿದೆ',
    craftDesc:
      'ನಿಮ್ಮ ಚರ್ಮದ ಫೋಟೋ, Grad-CAM ಗುರುತು ಮತ್ತು ಲಕ್ಷಣಗಳ ವಿವರಗಳನ್ನು ಮುದ್ರಿಸಬಹುದಾದ ಸಾರಾಂಶವಾಗಿ ರಚಿಸಿ, ವೈದ್ಯರ ಭೇಟಿಗೆ ಸ್ಪಷ್ಟ ಮಾಹಿತಿಯನ್ನು ಒದಗಿಸಿ.',
    craftNote: 'ಉದಾಹರಣಾತ್ಮಕ ಕ್ಲಿನಿಕ್ ಮತ್ತು ತಜ್ಞರ ಪ್ರದರ್ಶನ · ಶೈಕ್ಷಣಿಕ ಟ್ರಯಾಜ್ ಮಾರ್ಗದರ್ಶನ ಮಾತ್ರ',
    craftCta: 'ಸೈನ್-ಇನ್ ವಾಲ್ಟ್‌ಗೆ ತೆರಳಿ',
  },
}

const LANG_OPTIONS: { code: LangCode; label: string }[] = [
  { code: 'en', label: 'EN' },
  { code: 'hi', label: 'HI' },
  { code: 'kn', label: 'KN' },
]

function GoogleIcon() {
  return (
    <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  )
}

function AppleIcon() {
  return (
    <svg className="h-5 w-5 shrink-0 fill-current" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43Zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45Z" />
    </svg>
  )
}

type AuthTab = 'social' | 'email' | 'phone'

export function LoginPage({
  onLoginSuccess,
  onOpenResetPage,
  onOpenLegal,
  initialEmail = '',
  initialNotice = '',
  signedInUser = null,
  onReturnToDashboard,
  onSignOut,
  lang,
  onLangChange,
  theme,
  onToggleTheme,
}: LoginPageProps) {
  const rootRef = useRef<HTMLDivElement | null>(null)
  const [authTab, setAuthTab] = useState<AuthTab>(() =>
    initialEmail || initialNotice ? 'email' : 'social',
  )
  const [emailMode, setEmailMode] = useState<'signin' | 'signup'>('signin')
  const [emailName, setEmailName] = useState('')
  const [emailAddr, setEmailAddr] = useState(initialEmail)
  const [emailPass, setEmailPass] = useState('')
  const [phoneNum, setPhoneNum] = useState('')
  const [otpCode, setOtpCode] = useState('')
  const [phoneConfirm, setPhoneConfirm] = useState<ConfirmationResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [infoMsg, setInfoMsg] = useState<string | null>(initialNotice || null)
  const [error, setError] = useState<string | null>(null)

  const copy = LOGIN_COPY[lang]

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)')
    const ctx = gsap.context(() => {
      if (query.matches) {
        gsap.set('.login-stagger', { opacity: 1, y: 0 })
        return
      }
      gsap.fromTo(
        '.login-stagger',
        { opacity: 0, y: 18 },
        {
          opacity: 1,
          y: 0,
          duration: 0.55,
          stagger: 0.06,
          ease: 'power3.out',
          clearProps: 'transform',
        },
      )
    }, rootRef)

    return () => {
      ctx.revert()
    }
  }, [])

  const handleGoogleLogin = async () => {
    setError(null)
    setInfoMsg(null)
    setLoading(true)
    try {
      const user = await signInWithGoogle()
      onLoginSuccess(user)
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to sign in with Google right now. Please try again.',
      )
    } finally {
      setLoading(false)
    }
  }

  const handleAppleLogin = async () => {
    setError(null)
    setInfoMsg(null)
    setLoading(true)
    try {
      const user = await signInWithApple()
      onLoginSuccess(user)
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to sign in with Apple right now. Please try again.',
      )
    } finally {
      setLoading(false)
    }
  }

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setInfoMsg(null)
    if (!emailAddr.trim() || !emailPass) {
      setError('Enter both email and password.')
      return
    }
    if (emailMode === 'signup') {
      const check = evaluatePasswordStrength(emailPass)
      if (!check.hasMin8 || !check.hasAlphaMixed || !check.hasNumber || !check.hasSpecial) {
        setError(
          'Use at least 8 characters with upper & lowercase letters, a number, and a special symbol.',
        )
        return
      }
    }
    setLoading(true)
    try {
      const user =
        emailMode === 'signin'
          ? await signInWithEmailPassword(emailAddr, emailPass)
          : await registerWithEmailPassword(emailAddr, emailPass, emailName)
      onLoginSuccess(user)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Email authentication failed.')
    } finally {
      setLoading(false)
    }
  }

  const handleSendPhoneOtp = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setInfoMsg(null)
    setLoading(true)
    try {
      const conf = await startPhoneSignIn(phoneNum, 'recaptcha-phone-container')
      setPhoneConfirm(conf)
      setInfoMsg(`Verification code sent to ${phoneNum.trim()}.`)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not send OTP to that phone number.')
    } finally {
      setLoading(false)
    }
  }

  const handleVerifyPhoneOtp = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!phoneConfirm) return
    setError(null)
    setInfoMsg(null)
    setLoading(true)
    try {
      const user = await confirmPhoneOtp(phoneConfirm, otpCode)
      onLoginSuccess(user)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Invalid verification code.')
    } finally {
      setLoading(false)
    }
  }

  const handleDemoLogin = () => {
    onLoginSuccess({
      uid: 'local-guest-user',
      displayName: 'Guest Patient',
      email: 'guest@dermaai.local',
      photoURL: '',
      isDemo: true,
    })
  }

  return (
    <div
      ref={rootRef}
      className="relative min-h-screen w-full overflow-x-hidden bg-[#eef6f5] text-slate-900 transition-colors duration-300 dark:bg-[#020406] dark:text-slate-50"
    >
      <DermalBackdrop variant="login" theme={theme} />

      <div className="relative z-10 mx-auto flex min-h-screen max-w-6xl flex-col justify-between px-4 py-6 sm:px-8 sm:py-8">
        {/* Top bar */}
        <header className="login-stagger flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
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
                Clinical Skin Triage & Vault
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {signedInUser && onReturnToDashboard && (
              <Button
                type="button"
                size="sm"
                data-testid="home-return-dashboard-btn"
                onClick={onReturnToDashboard}
              >
                <span>Return to Dashboard</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            )}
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

        {/* Main 2-column hero + sign-in vault */}
        <main className="my-auto space-y-12 py-8 sm:py-10">
          <section className="grid items-center gap-8 lg:grid-cols-12 lg:gap-10">
            <div className="space-y-5 lg:col-span-7">
              <div className="login-stagger inline-flex items-center gap-2 rounded-full border border-teal-700/25 bg-teal-50/90 px-3.5 py-1.5 text-xs font-semibold text-teal-900 dark:border-teal-400/30 dark:bg-teal-950/70 dark:text-teal-200">
                <ShieldAlert className="h-4 w-4 shrink-0 text-teal-700 dark:text-teal-400" aria-hidden="true" />
                <span>{copy.badge}</span>
              </div>

              <BlurRevealText
                as="h1"
                className="login-stagger text-4xl font-bold leading-[1.06] tracking-[-0.03em] text-slate-900 dark:text-white sm:text-5xl lg:text-6xl"
              >
                {copy.headlinePrefix}
                <span
                  className="font-editorial font-serif italic font-normal text-teal-700 dark:text-teal-200"
                  style={{ fontFamily: '"Cormorant Garamond", Georgia, serif' }}
                >
                  {copy.headlineAccent}
                </span>
                {copy.headlineSuffix}
              </BlurRevealText>

              <p className="login-stagger max-w-xl text-base leading-relaxed text-slate-700 dark:text-slate-200 sm:text-lg">
                {copy.subhead}
              </p>

              {/* Clean Clinical Showcase visual strip */}
              <div className="login-stagger group relative overflow-hidden rounded-2xl border border-teal-900/15 bg-slate-950 shadow-2xl dark:border-white/15">
                <img
                  src="/images/hero-dermatoscope.webp"
                  alt="Clinical optical dermatoscope instrument in obsidian studio lighting"
                  width={1280}
                  height={714}
                  decoding="async"
                  className="h-52 w-full object-cover object-center transition-transform duration-700 ease-out group-hover:scale-[1.02] sm:h-64"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-black/15"
                />
                <div className="absolute inset-x-0 bottom-0 flex flex-wrap items-center justify-between gap-2 p-3.5 sm:p-4">
                  <span className="inline-flex items-center gap-2 rounded-full border border-white/18 bg-black/65 px-3 py-1.5 text-xs font-medium text-white backdrop-blur-md">
                    <Sparkles className="h-3.5 w-3.5 text-teal-300" aria-hidden="true" />
                    <span>{copy.heroCaption}</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-teal-400/25 bg-teal-950/75 px-3 py-1 font-mono text-[11px] font-medium text-teal-200 backdrop-blur-md">
                    <span className="h-1.5 w-1.5 rounded-full bg-teal-400" aria-hidden="true" />
                    <span>{copy.heroTelemetry}</span>
                  </span>
                </div>
              </div>
            </div>

            {/* Auth Card */}
            <div id="vault-auth" className="login-stagger lg:col-span-5">
              <SpotlightCard
                dark
                spotlightColor="rgba(20, 184, 166, 0.22)"
                className="rounded-[28px] p-6 sm:p-8"
              >
                <div className="space-y-5">
                  <div className="flex items-center gap-3">
                    <img
                      src="/dermaai-mark.png"
                      alt="DermaAI Vault emblem"
                      className="h-12 w-12 shrink-0 rounded-2xl object-cover shadow-md shadow-teal-950/30 ring-1 ring-teal-400/35"
                    />
                    <div>
                      <h2 className="text-xl font-bold text-slate-900 dark:text-white">{copy.cardTitle}</h2>
                      <p className="text-sm text-slate-600 dark:text-slate-300">{copy.cardDesc}</p>
                    </div>
                  </div>

                  {signedInUser && onReturnToDashboard && (
                    <div className="space-y-2.5 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs">
                      <p className="font-semibold text-emerald-900 dark:text-emerald-200">
                        Signed in as {signedInUser.displayName || signedInUser.email}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          size="sm"
                          onClick={onReturnToDashboard}
                        >
                          <span>Open My Dashboard</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Button>
                        {onSignOut && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={onSignOut}
                          >
                            Sign Out
                          </Button>
                        )}
                      </div>
                    </div>
                  )}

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

                  {/* 4 Firebase Provider Method Switcher */}
                  <div
                    role="tablist"
                    aria-label="Sign-in method"
                    className="grid grid-cols-3 gap-1 rounded-xl border border-slate-200 bg-slate-100/90 p-1 dark:border-white/12 dark:bg-white/6"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={authTab === 'social'}
                      onClick={() => {
                        setAuthTab('social')
                        setError(null)
                        setInfoMsg(null)
                      }}
                      className={cn(
                        'min-h-[36px] rounded-lg px-2 text-xs font-semibold transition-colors cursor-pointer',
                        authTab === 'social'
                          ? 'bg-white text-slate-900 shadow-xs dark:bg-white dark:text-slate-950'
                          : 'text-slate-600 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white',
                      )}
                    >
                      Google / Apple
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={authTab === 'email'}
                      onClick={() => {
                        setAuthTab('email')
                        setError(null)
                        setInfoMsg(null)
                      }}
                      className={cn(
                        'inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-semibold transition-colors cursor-pointer',
                        authTab === 'email'
                          ? 'bg-white text-slate-900 shadow-xs dark:bg-white dark:text-slate-950'
                          : 'text-slate-600 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white',
                      )}
                    >
                      <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Email</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={authTab === 'phone'}
                      onClick={() => {
                        setAuthTab('phone')
                        setError(null)
                        setInfoMsg(null)
                      }}
                      className={cn(
                        'inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-semibold transition-colors cursor-pointer',
                        authTab === 'phone'
                          ? 'bg-white text-slate-900 shadow-xs dark:bg-white dark:text-slate-950'
                          : 'text-slate-600 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white',
                      )}
                    >
                      <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Phone OTP</span>
                    </button>
                  </div>

                  {authTab === 'social' && (
                    <div className="space-y-2.5">
                      <Button
                        type="button"
                        size="lg"
                        onClick={handleGoogleLogin}
                        disabled={loading}
                        className="w-full justify-center bg-white text-slate-900 shadow-md hover:bg-slate-100"
                      >
                        {loading ? (
                          <>
                            <Loader2 className="h-5 w-5 animate-spin text-teal-700" aria-hidden="true" />
                            <span>{copy.signingIn}</span>
                          </>
                        ) : (
                          <>
                            <GoogleIcon />
                            <span>{copy.googleCta}</span>
                          </>
                        )}
                      </Button>

                      <Button
                        type="button"
                        size="lg"
                        variant="secondary"
                        onClick={handleAppleLogin}
                        disabled={loading}
                        className="w-full justify-center border border-slate-900 bg-slate-950 text-white shadow-md hover:bg-slate-900 dark:border-white/20 dark:bg-black dark:hover:bg-white/10"
                      >
                        <AppleIcon />
                        <span>Continue with Apple</span>
                      </Button>
                    </div>
                  )}

                  {authTab === 'email' && (
                    <form onSubmit={handleEmailSubmit} className="space-y-3">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">
                          {emailMode === 'signin' ? 'Sign in with Email' : 'Create Patient Vault'}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setEmailMode((m) => (m === 'signin' ? 'signup' : 'signin'))
                            setError(null)
                            setInfoMsg(null)
                          }}
                          className="font-semibold text-teal-700 hover:underline dark:text-teal-300 cursor-pointer"
                        >
                          {emailMode === 'signin' ? 'New here? Create account' : 'Already have an account?'}
                        </button>
                      </div>

                      {emailMode === 'signup' && (
                        <Input
                          type="text"
                          placeholder="Full Name (optional)"
                          aria-label="Full Name"
                          value={emailName}
                          onChange={(e) => setEmailName(e.target.value)}
                          autoComplete="name"
                        />
                      )}

                      <Input
                        type="email"
                        required
                        placeholder="you@example.com"
                        aria-label="Email address"
                        value={emailAddr}
                        onChange={(e) => setEmailAddr(e.target.value)}
                        autoComplete="email"
                      />

                      <PasswordInput
                        required
                        minLength={emailMode === 'signup' ? 8 : 6}
                        placeholder={
                          emailMode === 'signup'
                            ? 'Password (min. 8 characters recommended)'
                            : 'Password'
                        }
                        aria-label="Password"
                        value={emailPass}
                        onChange={(e) => setEmailPass(e.target.value)}
                        autoComplete={emailMode === 'signin' ? 'current-password' : 'new-password'}
                      />

                      {emailMode === 'signup' && (
                        <PasswordStrengthMeter password={emailPass} />
                      )}

                      <div className="flex items-center justify-between gap-2">
                        {emailMode === 'signin' ? (
                          <button
                            type="button"
                            onClick={() => onOpenResetPage(emailAddr.trim())}
                            disabled={loading}
                            className="text-xs font-medium text-slate-600 underline decoration-slate-400/50 underline-offset-2 hover:text-teal-700 dark:text-slate-300 dark:hover:text-teal-300 cursor-pointer"
                          >
                            Forgot password?
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-500 dark:text-slate-400">
                            Secured by Firebase Auth
                          </span>
                        )}
                      </div>

                      <Button
                        type="submit"
                        size="lg"
                        disabled={loading}
                        className="w-full justify-center"
                      >
                        {loading ? (
                          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        ) : (
                          <Mail className="h-4 w-4" aria-hidden="true" />
                        )}
                        <span>{emailMode === 'signin' ? 'Sign In with Email' : 'Create Account'}</span>
                      </Button>
                    </form>
                  )}

                  {authTab === 'phone' && (
                    <div className="space-y-3">
                      {!phoneConfirm ? (
                        <form onSubmit={handleSendPhoneOtp} className="space-y-3">
                          <div className="space-y-1">
                            <Input
                              type="tel"
                              required
                              placeholder="+91 98765 43210"
                              aria-label="Phone number with country code"
                              value={phoneNum}
                              onChange={(e) => setPhoneNum(e.target.value)}
                              autoComplete="tel"
                            />
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              Include country code (e.g. +91 for India, +1 for US).
                            </p>
                          </div>
                          <div id="recaptcha-phone-container" className="min-h-[10px] overflow-x-auto" />
                          <Button
                            type="submit"
                            size="lg"
                            disabled={loading}
                            className="w-full justify-center"
                          >
                            {loading ? (
                              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                            ) : (
                              <Phone className="h-4 w-4" aria-hidden="true" />
                            )}
                            <span>Send Verification OTP</span>
                          </Button>
                        </form>
                      ) : (
                        <form onSubmit={handleVerifyPhoneOtp} className="space-y-3">
                          <Input
                            type="text"
                            inputMode="numeric"
                            required
                            maxLength={8}
                            placeholder="Enter 6-digit SMS OTP"
                            aria-label="6-digit SMS OTP"
                            value={otpCode}
                            onChange={(e) => setOtpCode(e.target.value)}
                            autoComplete="one-time-code"
                          />
                          <div className="flex items-center gap-2">
                            <Button
                              type="submit"
                              size="lg"
                              disabled={loading}
                              className="flex-1 justify-center"
                            >
                              {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                              <span>Verify & Sign In</span>
                            </Button>
                            <Button
                              type="button"
                              size="lg"
                              variant="secondary"
                              disabled={loading}
                              onClick={() => {
                                clearPhoneRecaptcha()
                                setPhoneConfirm(null)
                                setOtpCode('')
                                setInfoMsg(null)
                              }}
                            >
                              Change
                            </Button>
                          </div>
                        </form>
                      )}
                    </div>
                  )}

                  {!isFirebaseConfigured ? (
                    <div className="space-y-3 rounded-2xl border border-amber-300 bg-amber-50/90 p-4 dark:border-amber-400/35 dark:bg-amber-950/55">
                      <p className="text-xs leading-relaxed text-amber-900 dark:text-amber-100">{copy.previewNote}</p>
                      <Button
                        type="button"
                        variant="secondary"
                        size="lg"
                        onClick={handleDemoLogin}
                        className="w-full justify-center border-teal-700/30 bg-teal-700 text-white hover:bg-teal-600 dark:border-teal-400/40"
                      >
                        {copy.previewCta}
                      </Button>
                    </div>
                  ) : (
                    <div className="space-y-2.5 pt-1">
                      <Button
                        type="button"
                        variant="secondary"
                        size="lg"
                        onClick={handleDemoLogin}
                        className="w-full justify-center border border-slate-300 bg-slate-100 text-slate-800 hover:bg-slate-200 dark:border-white/15 dark:bg-white/6 dark:text-slate-200 dark:hover:bg-white/12"
                      >
                        {copy.previewCta}
                      </Button>
                      <p className="text-center text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                        Guest mode works instantly on any link. Google Sign-In works on localhost or after adding your tunnel domain to Firebase Authorized Domains.
                      </p>
                    </div>
                  )}

                  <div className="flex items-center gap-2 border-t border-slate-200 pt-4 text-xs text-slate-600 dark:border-white/10 dark:text-slate-300">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-teal-700 dark:text-teal-400" aria-hidden="true" />
                    <span>{copy.privacyNote}</span>
                  </div>
                </div>
              </SpotlightCard>
            </div>
          </section>

          {/* Below the fold: Four Dedicated Clinical Experiences */}
          <section aria-labelledby="experiences-heading" className="space-y-4 pt-2">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-teal-700 dark:text-teal-300">
                  {copy.experiencesEyebrow}
                </p>
                <h2
                  id="experiences-heading"
                  className="mt-1 text-xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-2xl"
                >
                  {copy.experiencesTitle}
                </h2>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-5">
              {copy.experiences.map((item, idx) => {
                const Icon =
                  idx === 0
                    ? ScanLine
                    : idx === 1
                      ? MapPin
                      : idx === 2
                        ? FolderHeart
                        : idx === 3
                          ? CalendarClock
                          : Cpu
                return (
                  <SpotlightCard
                    key={item.step}
                    className="rounded-2xl p-5"
                    spotlightColor="rgba(20, 184, 166, 0.14)"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-teal-700/15 bg-teal-500/12 text-teal-700 dark:border-teal-400/25 dark:text-teal-300">
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </div>
                      <span className="font-mono text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        {item.step}
                      </span>
                    </div>
                    <h3 className="mt-4 text-sm font-bold text-slate-900 dark:text-white">{item.title}</h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                      {item.desc}
                    </p>
                    <p className="mt-3 font-mono text-[10px] font-semibold uppercase tracking-wider text-teal-700 dark:text-teal-300">
                      {item.tag}
                    </p>
                  </SpotlightCard>
                )
              })}
            </div>
          </section>

          {/* Compact Clinical Craft Strip */}
          <section className="glass-panel overflow-hidden rounded-[24px] p-4 sm:p-5">
            <div className="grid items-center gap-5 lg:grid-cols-12">
              <div className="relative overflow-hidden rounded-2xl border border-teal-900/12 bg-slate-950 lg:col-span-5 dark:border-white/12">
                <img
                  src="/images/clinic-sanctuary.webp"
                  alt="Calm modern dermatology consultation interior"
                  width={1280}
                  height={714}
                  loading="lazy"
                  decoding="async"
                  className="h-44 w-full object-cover object-center sm:h-48"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent"
                />
                <div className="absolute bottom-3 left-3 flex items-center gap-2.5">
                  <div className="flex -space-x-2.5">
                    <img
                      src="/images/doctor-specialist-1.webp"
                      alt="Illustrative female senior dermatologist specialist"
                      width={720}
                      height={964}
                      loading="lazy"
                      decoding="async"
                      className="h-10 w-10 rounded-full object-cover object-top ring-2 ring-black/80"
                    />
                    <img
                      src="/images/doctor-specialist-2.webp"
                      alt="Illustrative male senior dermatologist specialist"
                      width={720}
                      height={964}
                      loading="lazy"
                      decoding="async"
                      className="h-10 w-10 rounded-full object-cover object-top ring-2 ring-black/80"
                    />
                  </div>
                  <span className="rounded-full border border-white/15 bg-black/60 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-md">
                    {copy.craftTitle}
                  </span>
                </div>
              </div>

              <div className="space-y-3 lg:col-span-7">
                <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-teal-700 dark:text-teal-300">
                  {copy.craftEyebrow}
                </p>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white sm:text-xl">
                  {copy.craftTitle}
                </h3>
                <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  {copy.craftDesc}
                </p>
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    {copy.craftNote}
                  </span>
                  <a
                    href="#vault-auth"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-teal-700/20 bg-teal-50 px-3.5 py-2 text-xs font-semibold text-teal-800 transition-colors hover:bg-teal-100 dark:border-teal-400/30 dark:bg-teal-500/15 dark:text-teal-200 dark:hover:bg-teal-500/25"
                  >
                    <span>{copy.craftCta}</span>
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                </div>
              </div>
            </div>
          </section>
        </main>

        <footer className="login-stagger flex flex-col items-center justify-center gap-2 text-center text-xs text-slate-600 dark:text-slate-400 sm:flex-row sm:gap-4">
          <span>
            DermaAI Educational Screening · EfficientNet-B0 (9 Classes) · Always consult a licensed dermatologist for clinical decisions.
          </span>
          <span className="inline-flex items-center gap-3 font-medium">
            <a
              href="/privacy"
              onClick={(e) => {
                if (onOpenLegal) {
                  e.preventDefault()
                  onOpenLegal('privacy')
                }
              }}
              className="underline decoration-slate-500/40 underline-offset-2 hover:text-teal-700 dark:hover:text-teal-300"
            >
              Privacy Policy
            </a>
            <span aria-hidden="true">·</span>
            <a
              href="/terms"
              onClick={(e) => {
                if (onOpenLegal) {
                  e.preventDefault()
                  onOpenLegal('terms')
                }
              }}
              className="underline decoration-slate-500/40 underline-offset-2 hover:text-teal-700 dark:hover:text-teal-300"
            >
              Terms of Service
            </a>
          </span>
        </footer>
      </div>
    </div>
  )
}
