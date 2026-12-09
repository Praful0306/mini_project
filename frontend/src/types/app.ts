export type RiskTier = 'high' | 'moderate' | 'low'

export type LangCode = 'en' | 'hi' | 'kn'

export type NavTab = 'dashboard' | 'doctors' | 'history' | 'calendar' | 'model' | 'settings'

export interface AppUser {
  uid: string
  displayName: string
  email: string
  photoURL: string
  isDemo?: boolean
}

export interface PredictClassScore {
  name: string
  score: number
  info: string
  precautions: string[]
}

export interface PhotoQualityAssessment {
  score: number
  status: 'good' | 'warn' | 'poor'
  blurVar?: number
  brightness?: number
  contrast?: number
  glarePct?: number
  warnings: string[]
}

export interface OodAssessment {
  uncertain: boolean
  reason?: string
  entropy: number
  energy: number
  maxProb: number
}

export interface RiskSummary {
  tier: RiskTier
  label: string
  reason: string
  malignant_in_top3: boolean
  oodUncertain?: boolean
  oodReason?: string
}

export interface PredictResponse {
  shown: string
  heat: string
  results: PredictClassScore[]
  risk: RiskSummary
  quality?: PhotoQualityAssessment
  ood?: OodAssessment
}

export interface HospitalPlace {
  name: string
  lat: number
  lon: number
  km: number
  skin: boolean
  isHospital?: boolean
  specialtyType?: string
  address?: string
  phone: string
}

export interface HospitalsResponse {
  lat: number
  lon: number
  radiusKm?: number
  locationLabel?: string
  places: HospitalPlace[]
}

export interface PerformanceRow {
  name: string
  precision: number
  recall: number
  f1: number
  info: string
}

export interface PerformanceResponse {
  rows: PerformanceRow[]
  matrix: number[][]
  correct: number
  count: number
  macro_f1: number
}

export type PrescriptionOutcome = 'helped' | 'irritated' | 'ongoing'

export interface ScanRecord {
  id: string
  uid: string
  topClass: string
  riskTier: RiskTier
  riskLabel: string
  confidence: number
  redFlags: string[]
  scores: { name: string; score: number }[]
  notes?: string
  clinicName?: string
  spotLabel?: string
  triggers?: string[]
  urgencyWindow?: string
  thumbnail?: string
  imageUrl?: string
  heatUrl?: string
  createdAt: string
}

export interface MedicationEntry {
  name: string
  dosage: string
  frequency: string
  duration: string
  instructions?: string
}

export interface PrescriptionRecord {
  id: string
  uid: string
  doctorName: string
  clinicName?: string
  visitDate: string
  condition?: string
  medications: MedicationEntry[]
  followUpDate?: string
  followUpTime?: string
  reminderMinutes?: number
  outcome?: PrescriptionOutcome
  notes?: string
  scanId?: string
  reportName?: string
  reportUrl?: string
  reportDataUrl?: string
  reportMime?: string
  createdAt: string
}

export interface ExtraApiKeySummary {
  label: string
  hasKey: boolean
  mask: string
}

export interface UserSettingsState {
  fullName: string
  phone: string
  email: string
  hasGroqKey: boolean
  groqKeyMask: string
  extraKeys: ExtraApiKeySummary[]
  updatedAt: string
  isAdmin?: boolean
  sharedAiAvailable?: boolean
  sharedAiEnabled?: boolean
  adminHasGroqKey?: boolean
  adminGroqMask?: string
}

export interface UserSettingsUpdateInput {
  fullName: string
  phone: string
  email: string
  groqApiKey?: string
  clearGroqKey?: boolean
  extraApiKeys?: { label: string; value?: string; clear?: boolean }[]
}

export interface AdminGroqConfigInput {
  groqApiKey?: string
  clearGroqKey?: boolean
  sharedAiEnabled: boolean
}

export type AssistantAction =
  | { type: 'navigate'; tab: NavTab; label?: string }
  | { type: 'search_dermatologists'; city: string; radiusKm?: number; label?: string }
  | {
      type: 'schedule_followup'
      doctorName: string
      clinicName?: string
      amount: number
      unit: 'days' | 'weeks' | 'months'
      time: string
      exactDate?: string
      label?: string
    }
  | { type: 'open_flare_compare'; label?: string }
  | { type: 'set_theme'; theme: 'light' | 'dark'; label?: string }
  | { type: 'set_lang'; lang: LangCode; label?: string }
  | { type: 'summarize_vault'; label?: string }
  | { type: 'enter_preview'; label?: string; autoRun?: boolean }
  | { type: 'open_auth'; label?: string }
  | { type: 'open_reset'; label?: string }
  | { type: 'open_legal'; doc: 'privacy' | 'terms'; label?: string }

export interface AssistantChatResponse {
  reply: string
  actions: AssistantAction[]
  masked?: boolean
  provider?: string
  requiresKey?: boolean
  keySource?: 'user' | 'admin' | 'none'
}

export interface AssistantStatusResponse {
  aiReady: boolean
  sharedAiAvailable: boolean
  keySource: 'user' | 'admin' | 'none'
}

export interface AssistantChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  actions?: AssistantAction[]
  provider?: string
  requiresKey?: boolean
  keySource?: 'user' | 'admin' | 'none'
  timestamp: string
}
export interface SavedDoctorRecord {
  id: string
  uid: string
  name: string
  lat: number
  lon: number
  phone?: string
  skin: boolean
  savedAt: string
}
