import { getAnalytics, isSupported as isAnalyticsSupported } from 'firebase/analytics'
import { initializeApp, type FirebaseApp } from 'firebase/app'
import {
  GoogleAuthProvider,
  OAuthProvider,
  RecaptchaVerifier,
  applyActionCode,
  confirmPasswordReset,
  createUserWithEmailAndPassword,
  getAuth,
  getRedirectResult,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPhoneNumber,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updateProfile,
  verifyPasswordResetCode,
  type Auth,
  type ConfirmationResult,
  type User,
} from 'firebase/auth'
import type { AppUser } from '@/types/app'

export type { ConfirmationResult }

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY as string | undefined,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET as string | undefined,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID as string | undefined,
  appId: import.meta.env.VITE_FIREBASE_APP_ID as string | undefined,
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID as string | undefined,
}

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId,
)

let app: FirebaseApp | null = null
let auth: Auth | null = null
let phoneRecaptcha: RecaptchaVerifier | null = null

if (isFirebaseConfigured) {
  app = initializeApp(firebaseConfig)
  auth = getAuth(app)
  if (firebaseConfig.measurementId && typeof window !== 'undefined') {
    isAnalyticsSupported()
      .then((ok) => {
        if (ok && app) {
          getAnalytics(app)
        }
      })
      .catch(() => {})
  }
}

export { auth }

function mapFirebaseUser(user: User): AppUser {
  const fallbackName =
    user.displayName ||
    user.email?.split('@')[0] ||
    user.phoneNumber ||
    'DermaAI User'
  return {
    uid: user.uid,
    displayName: fallbackName,
    email: user.email || user.phoneNumber || '',
    photoURL: user.photoURL || '',
    isDemo: false,
  }
}

export function formatAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code ?? ''
  switch (code) {
    case 'auth/unauthorized-domain':
      return `Domain "${window.location.hostname}" is not yet in Firebase Authorized Domains. Add it in Firebase Console → Authentication → Settings → Authorized domains, or use Local Mode below.`
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password. Please check and try again.'
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Switch to Sign In instead.'
    case 'auth/weak-password':
      return 'Password must be at least 6 characters long.'
    case 'auth/invalid-email':
      return 'Please enter a valid email address.'
    case 'auth/invalid-phone-number':
      return 'Enter a valid phone number with country code (e.g., +919876543210).'
    case 'auth/invalid-verification-code':
      return 'Incorrect 6-digit OTP code. Please check the SMS and try again.'
    case 'auth/code-expired':
      return 'This OTP code has expired. Request a new code.'
    case 'auth/invalid-action-code':
    case 'auth/expired-action-code':
      return 'This password reset link or code is invalid or expired. Request a fresh reset link.'
    case 'auth/too-many-requests':
      return 'Too many attempts. Wait a short moment before trying again.'
    case 'auth/popup-closed-by-user':
      return 'Sign-in window was closed before completing authentication.'
    case 'auth/operation-not-allowed':
      return 'This provider is not enabled yet in Firebase Console → Authentication → Sign-in method.'
    default:
      return err instanceof Error ? err.message : 'Unable to sign in right now. Please try again.'
  }
}

export async function getFirebaseIdToken(): Promise<string | null> {
  if (!auth?.currentUser) return null
  return auth.currentUser.getIdToken()
}

export async function signInWithGoogle(): Promise<AppUser> {
  if (!auth) {
    throw new Error('Firebase is not configured yet. Set VITE_FIREBASE_* in frontend/.env.local.')
  }
  const provider = new GoogleAuthProvider()
  provider.setCustomParameters({ prompt: 'select_account' })
  try {
    const cred = await signInWithPopup(auth, provider)
    return mapFirebaseUser(cred.user)
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code ?? ''
    if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
      await signInWithRedirect(auth, provider)
      throw new Error('Redirecting to Google Sign-In...')
    }
    throw new Error(formatAuthError(err))
  }
}

export async function signInWithApple(): Promise<AppUser> {
  if (!auth) {
    throw new Error('Firebase is not configured yet. Set VITE_FIREBASE_* in frontend/.env.local.')
  }
  const provider = new OAuthProvider('apple.com')
  provider.addScope('email')
  provider.addScope('name')
  try {
    const cred = await signInWithPopup(auth, provider)
    return mapFirebaseUser(cred.user)
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code ?? ''
    if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
      await signInWithRedirect(auth, provider)
      throw new Error('Redirecting to Apple Sign-In...')
    }
    throw new Error(formatAuthError(err))
  }
}

export async function signInWithEmailPassword(email: string, password: string): Promise<AppUser> {
  if (!auth) {
    throw new Error('Firebase is not configured yet.')
  }
  try {
    const cred = await signInWithEmailAndPassword(auth, email.trim(), password)
    return mapFirebaseUser(cred.user)
  } catch (err: unknown) {
    throw new Error(formatAuthError(err))
  }
}

export async function registerWithEmailPassword(
  email: string,
  password: string,
  displayName?: string,
): Promise<AppUser> {
  if (!auth) {
    throw new Error('Firebase is not configured yet.')
  }
  try {
    const cred = await createUserWithEmailAndPassword(auth, email.trim(), password)
    const cleanName = displayName?.trim()
    if (cleanName) {
      await updateProfile(cred.user, { displayName: cleanName.slice(0, 80) })
    }
    return mapFirebaseUser(cred.user)
  } catch (err: unknown) {
    throw new Error(formatAuthError(err))
  }
}

export async function sendEmailReset(email: string): Promise<'custom-smtp' | 'firebase-client'> {
  const clean = email.trim()
  if (typeof window !== 'undefined' && window.location.protocol.startsWith('http')) {
    try {
      const resp = await fetch('/api/auth/request-reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: clean }),
      })
      const payload = (await resp.json().catch(() => ({}))) as {
        ok?: boolean
        fallbackToFirebaseClient?: boolean
        error?: string
      }
      if (resp.ok && payload.ok) {
        return 'custom-smtp'
      }
      if (resp.status === 429 || (resp.status === 400 && !payload.fallbackToFirebaseClient)) {
        throw new Error(payload.error || 'Could not send reset link.')
      }
    } catch (customErr: unknown) {
      if (customErr instanceof Error && customErr.message.includes('Wait 20 seconds')) {
        throw customErr
      }
      // Fall through cleanly to Firebase client reset if custom SMTP endpoint is unconfigured (501)
    }
  }

  if (!auth) {
    throw new Error('Firebase is not configured yet.')
  }
  try {
    if (typeof window !== 'undefined' && window.location.protocol.startsWith('http')) {
      try {
        await sendPasswordResetEmail(auth, clean, {
          url: `${window.location.origin}/?reset=complete`,
        })
        return 'firebase-client'
      } catch (innerErr: unknown) {
        const code = (innerErr as { code?: string })?.code ?? ''
        if (code !== 'auth/unauthorized-continue-uri' && code !== 'auth/invalid-continue-uri') {
          throw innerErr
        }
      }
    }
    await sendPasswordResetEmail(auth, clean)
    return 'firebase-client'
  } catch (err: unknown) {
    throw new Error(formatAuthError(err))
  }
}

export async function applyEmailActionCode(oobCode: string): Promise<void> {
  if (!auth) {
    throw new Error('Firebase is not configured yet.')
  }
  try {
    await applyActionCode(auth, oobCode.trim())
  } catch (err: unknown) {
    throw new Error(formatAuthError(err))
  }
}

export async function verifyResetActionCode(oobCode: string): Promise<string> {
  if (!auth) {
    throw new Error('Firebase is not configured yet.')
  }
  try {
    return await verifyPasswordResetCode(auth, oobCode.trim())
  } catch (err: unknown) {
    throw new Error(formatAuthError(err))
  }
}

export async function completePasswordReset(
  oobCode: string,
  newPassword: string,
): Promise<void> {
  if (!auth) {
    throw new Error('Firebase is not configured yet.')
  }
  try {
    await confirmPasswordReset(auth, oobCode.trim(), newPassword)
  } catch (err: unknown) {
    throw new Error(formatAuthError(err))
  }
}

export function clearPhoneRecaptcha(): void {
  if (phoneRecaptcha) {
    try {
      phoneRecaptcha.clear()
    } catch {
      // Ignore already cleared verifier
    }
    phoneRecaptcha = null
  }
}

export async function startPhoneSignIn(
  phoneE164: string,
  recaptchaContainerId: string,
): Promise<ConfirmationResult> {
  if (!auth) {
    throw new Error('Firebase is not configured yet.')
  }
  const cleanPhone = phoneE164.trim()
  if (!cleanPhone.startsWith('+') || cleanPhone.length < 8) {
    throw new Error('Include country code in E.164 format (for example +919876543210).')
  }
  clearPhoneRecaptcha()
  try {
    phoneRecaptcha = new RecaptchaVerifier(auth, recaptchaContainerId, {
      size: 'normal',
    })
    return await signInWithPhoneNumber(auth, cleanPhone, phoneRecaptcha)
  } catch (err: unknown) {
    clearPhoneRecaptcha()
    throw new Error(formatAuthError(err))
  }
}

export async function confirmPhoneOtp(
  confirmation: ConfirmationResult,
  code: string,
): Promise<AppUser> {
  try {
    const cred = await confirmation.confirm(code.trim())
    clearPhoneRecaptcha()
    return mapFirebaseUser(cred.user)
  } catch (err: unknown) {
    throw new Error(formatAuthError(err))
  }
}

export async function signOutUser(): Promise<void> {
  if (auth) {
    await signOut(auth)
  }
}

export function subscribeToAuth(callback: (user: AppUser | null) => void): () => void {
  if (!auth) {
    callback(null)
    return () => {}
  }
  getRedirectResult(auth).catch(() => {})
  return onAuthStateChanged(auth, (fbUser) => {
    callback(fbUser ? mapFirebaseUser(fbUser) : null)
  })
}
