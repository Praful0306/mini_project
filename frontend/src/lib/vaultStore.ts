import { getFirebaseIdToken } from '@/lib/firebase'
import type {
  AdminGroqConfigInput,
  AppUser,
  AssistantChatResponse,
  AssistantStatusResponse,
  PrescriptionRecord,
  SavedDoctorRecord,
  ScanRecord,
  UserSettingsState,
  UserSettingsUpdateInput,
} from '@/types/app'

function localKey(uid: string, kind: 'scans' | 'prescriptions' | 'doctors'): string {
  return `dermaai:${uid}:${kind}`
}

function readLocal<T>(uid: string, kind: 'scans' | 'prescriptions' | 'doctors'): T[] {
  try {
    const raw = localStorage.getItem(localKey(uid, kind))
    return raw ? (JSON.parse(raw) as T[]) : []
  } catch {
    return []
  }
}

function writeLocal<T>(uid: string, kind: 'scans' | 'prescriptions' | 'doctors', items: T[]): void {
  try {
    localStorage.setItem(localKey(uid, kind), JSON.stringify(items))
  } catch {
    // Ignore storage quota errors in fallback mode
  }
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = await getFirebaseIdToken()
  if (!token) {
    throw new Error('Missing Firebase session token.')
  }
  const headers = new Headers(init.headers)
  headers.set('Authorization', `Bearer ${token}`)
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }
  const res = await fetch(path, { ...init, headers })
  const data = (await res.json()) as T & { error?: string }
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`)
  }
  return data
}

export async function ensureUserProfile(user: AppUser): Promise<void> {
  if (user.isDemo) return
  await apiFetch('/api/vault/profile', {
    method: 'POST',
    body: JSON.stringify({
      displayName: user.displayName,
      email: user.email,
      photoURL: user.photoURL,
    }),
  })
}

export async function createCompactThumbnail(dataUrl: string, maxSide = 112): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height))
      const w = Math.max(1, Math.round(img.width * scale))
      const h = Math.max(1, Math.round(img.height * scale))
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        resolve('')
        return
      }
      ctx.drawImage(img, 0, 0, w, h)
      resolve(canvas.toDataURL('image/jpeg', 0.65))
    }
    img.onerror = () => resolve('')
    img.src = dataUrl
  })
}

export interface SaveScanInput extends Omit<ScanRecord, 'id' | 'uid' | 'createdAt'> {
  shownDataUrl?: string
  heatDataUrl?: string
}

export async function listScans(user: AppUser): Promise<ScanRecord[]> {
  if (user.isDemo) {
    return readLocal<ScanRecord>(user.uid, 'scans')
  }
  const res = await apiFetch<{ items: ScanRecord[] }>('/api/vault/scans')
  return res.items
}

export async function saveScan(user: AppUser, payload: SaveScanInput): Promise<ScanRecord> {
  const createdAt = new Date().toISOString()
  if (user.isDemo) {
    const { shownDataUrl: _s, heatDataUrl: _h, ...rest } = payload
    const item: ScanRecord = { ...rest, uid: user.uid, createdAt, id: crypto.randomUUID() }
    const next = [item, ...readLocal<ScanRecord>(user.uid, 'scans')].slice(0, 40)
    writeLocal(user.uid, 'scans', next)
    return item
  }
  const res = await apiFetch<{ item: ScanRecord }>('/api/vault/scans', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  return res.item
}

export async function removeScan(user: AppUser, id: string): Promise<void> {
  if (user.isDemo) {
    writeLocal(
      user.uid,
      'scans',
      readLocal<ScanRecord>(user.uid, 'scans').filter((s) => s.id !== id),
    )
    return
  }
  await apiFetch(`/api/vault/scans/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

export async function listPrescriptions(user: AppUser): Promise<PrescriptionRecord[]> {
  if (user.isDemo) {
    return readLocal<PrescriptionRecord>(user.uid, 'prescriptions')
  }
  const res = await apiFetch<{ items: PrescriptionRecord[] }>('/api/vault/prescriptions')
  return res.items
}

export async function savePrescription(
  user: AppUser,
  payload: Omit<PrescriptionRecord, 'id' | 'uid' | 'createdAt'>,
): Promise<PrescriptionRecord> {
  const createdAt = new Date().toISOString()
  if (user.isDemo) {
    const item: PrescriptionRecord = { ...payload, uid: user.uid, createdAt, id: crypto.randomUUID() }
    const next = [item, ...readLocal<PrescriptionRecord>(user.uid, 'prescriptions')]
    writeLocal(user.uid, 'prescriptions', next)
    return item
  }
  const res = await apiFetch<{ item: PrescriptionRecord }>('/api/vault/prescriptions', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  return res.item
}

export async function updatePrescriptionMeta(
  user: AppUser,
  id: string,
  patch: Partial<
    Pick<PrescriptionRecord, 'outcome' | 'followUpDate' | 'followUpTime' | 'reminderMinutes'>
  >,
): Promise<PrescriptionRecord | null> {
  if (user.isDemo) {
    const items = readLocal<PrescriptionRecord>(user.uid, 'prescriptions')
    let updatedItem: PrescriptionRecord | null = null
    const next = items.map((p) => {
      if (p.id !== id) return p
      updatedItem = { ...p, ...patch }
      return updatedItem
    })
    writeLocal(user.uid, 'prescriptions', next)
    return updatedItem
  }
  const res = await apiFetch<{ item: PrescriptionRecord }>(
    `/api/vault/prescriptions/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(patch),
    },
  )
  return res.item
}

export async function removePrescription(user: AppUser, id: string): Promise<void> {
  if (user.isDemo) {
    writeLocal(
      user.uid,
      'prescriptions',
      readLocal<PrescriptionRecord>(user.uid, 'prescriptions').filter((p) => p.id !== id),
    )
    return
  }
  await apiFetch(`/api/vault/prescriptions/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

export async function listSavedDoctors(user: AppUser): Promise<SavedDoctorRecord[]> {
  if (user.isDemo) {
    return readLocal<SavedDoctorRecord>(user.uid, 'doctors')
  }
  const res = await apiFetch<{ items: SavedDoctorRecord[] }>('/api/vault/doctors')
  return res.items
}

export async function saveDoctor(
  user: AppUser,
  payload: Omit<SavedDoctorRecord, 'id' | 'uid' | 'savedAt'>,
): Promise<SavedDoctorRecord> {
  const savedAt = new Date().toISOString()
  if (user.isDemo) {
    const existing = readLocal<SavedDoctorRecord>(user.uid, 'doctors').filter(
      (d) => d.name !== payload.name,
    )
    const item: SavedDoctorRecord = { ...payload, uid: user.uid, savedAt, id: crypto.randomUUID() }
    writeLocal(user.uid, 'doctors', [item, ...existing])
    return item
  }
  const res = await apiFetch<{ item: SavedDoctorRecord }>('/api/vault/doctors', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  return res.item
}

export async function removeSavedDoctor(user: AppUser, id: string): Promise<void> {
  if (user.isDemo) {
    writeLocal(
      user.uid,
      'doctors',
      readLocal<SavedDoctorRecord>(user.uid, 'doctors').filter((d) => d.id !== id),
    )
    return
  }
  await apiFetch(`/api/vault/doctors/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

interface DemoStoredSettings {
  fullName: string
  phone: string
  email: string
  groqApiKey: string
  extraKeys: Record<string, string>
  updatedAt: string
}

function maskLocalSecret(raw: string): string {
  const clean = (raw || '').trim()
  if (!clean) return ''
  if (clean.length <= 8) return '••••'
  const prefix = clean.startsWith('gsk_') || clean.startsWith('sk-') || clean.startsWith('hf_') ? clean.slice(0, 4) : ''
  return `${prefix}••••${clean.slice(-4)}`
}

function readDemoSettings(uid: string): DemoStoredSettings {
  try {
    const raw = localStorage.getItem(`dermaai:${uid}:settings`)
    if (raw) {
      return JSON.parse(raw) as DemoStoredSettings
    }
  } catch {
    // Ignore storage read error
  }
  return { fullName: '', phone: '', email: '', groqApiKey: '', extraKeys: {}, updatedAt: '' }
}

export async function loadUserSettings(user: AppUser): Promise<UserSettingsState> {
  if (user.isDemo) {
    const d = readDemoSettings(user.uid)
    return {
      fullName: d.fullName || '',
      phone: d.phone || '',
      email: d.email || '',
      hasGroqKey: Boolean(d.groqApiKey),
      groqKeyMask: maskLocalSecret(d.groqApiKey),
      extraKeys: Object.entries(d.extraKeys || {})
        .filter(([, v]) => Boolean(v))
        .map(([label, v]) => ({ label, hasKey: true, mask: maskLocalSecret(v) })),
      updatedAt: d.updatedAt || '',
    }
  }
  const res = await apiFetch<{ settings: UserSettingsState }>('/api/settings')
  return res.settings
}

export async function saveUserSettings(
  user: AppUser,
  input: UserSettingsUpdateInput,
): Promise<UserSettingsState> {
  if (user.isDemo) {
    const existing = readDemoSettings(user.uid)
    const nextExtra = { ...(existing.extraKeys || {}) }
    if (input.extraApiKeys) {
      for (const item of input.extraApiKeys) {
        const cleanLabel = item.label.trim().slice(0, 60)
        if (!cleanLabel) continue
        if (item.clear) {
          delete nextExtra[cleanLabel]
        } else if (item.value && item.value.trim()) {
          nextExtra[cleanLabel] = item.value.trim().slice(0, 300)
        }
      }
    }
    const nextGroq = input.clearGroqKey
      ? ''
      : input.groqApiKey?.trim() || existing.groqApiKey || ''
    const next: DemoStoredSettings = {
      fullName: input.fullName.trim().slice(0, 120),
      phone: input.phone.trim().slice(0, 40),
      email: input.email.trim().slice(0, 160),
      groqApiKey: nextGroq,
      extraKeys: nextExtra,
      updatedAt: new Date().toISOString(),
    }
    try {
      localStorage.setItem(`dermaai:${user.uid}:settings`, JSON.stringify(next))
    } catch {
      // Ignore storage quota errors
    }
    return loadUserSettings(user)
  }

  const res = await apiFetch<{ settings: UserSettingsState }>('/api/settings', {
    method: 'PUT',
    body: JSON.stringify(input),
  })
  return res.settings
}

export async function saveAdminGroqKey(
  user: AppUser,
  input: AdminGroqConfigInput,
): Promise<UserSettingsState> {
  if (user.isDemo) {
    throw new Error('Admin shared Groq key requires an authenticated admin session.')
  }
  const res = await apiFetch<{ settings: UserSettingsState }>('/api/admin/groq-key', {
    method: 'PUT',
    body: JSON.stringify(input),
  })
  return res.settings
}

export async function getAssistantStatus(user: AppUser | null): Promise<AssistantStatusResponse> {
  if (user && !user.isDemo) {
    try {
      return await apiFetch<AssistantStatusResponse>('/api/assistant/status')
    } catch {
      return { aiReady: false, sharedAiAvailable: false, keySource: 'none' }
    }
  }
  const demoHasKey = Boolean(user?.isDemo && readDemoSettings(user.uid).groqApiKey.trim())
  try {
    const res = await fetch('/api/assistant/status')
    if (res.ok) {
      const data = (await res.json()) as AssistantStatusResponse
      if (data.aiReady) return data
      if (demoHasKey) {
        return { aiReady: true, sharedAiAvailable: data.sharedAiAvailable, keySource: 'user' }
      }
      return data
    }
  } catch {
    // Ignore transient status probe error
  }
  return demoHasKey
    ? { aiReady: true, sharedAiAvailable: false, keySource: 'user' }
    : { aiReady: false, sharedAiAvailable: false, keySource: 'none' }
}

export async function sendAssistantChat(
  user: AppUser | null,
  payload: {
    message: string
    history: { role: 'user' | 'assistant'; content: string }[]
    context: Record<string, unknown>
  },
): Promise<AssistantChatResponse> {
  if (!user || user.isDemo) {
    const demoKey = user ? readDemoSettings(user.uid).groqApiKey : ''
    const res = await fetch('/api/assistant/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...payload,
        ...(demoKey ? { clientGroqKey: demoKey } : {}),
      }),
    })
    const data = (await res.json()) as AssistantChatResponse & { error?: string }
    if (!res.ok) {
      throw new Error(data.error || `Request failed (${res.status})`)
    }
    return data
  }
  return apiFetch<AssistantChatResponse>('/api/assistant/chat', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export async function sendFollowUpEmailReminder(
  user: AppUser,
  rx: PrescriptionRecord,
): Promise<void> {
  if (user.isDemo) {
    throw new Error('Sign in with your verified email account to send email reminders.')
  }
  await apiFetch<{ ok: boolean }>('/api/vault/send-followup-reminder', {
    method: 'POST',
    body: JSON.stringify({
      doctorName: rx.doctorName,
      clinicName: rx.clinicName || '',
      followUpDate: rx.followUpDate || '',
      followUpTime: rx.followUpTime || '10:00',
    }),
  })
}
