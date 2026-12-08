import * as React from 'react'
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/primitives'
import { TRANSLATIONS } from '@/data/translations'
import type { LangCode } from '@/types/app'

export type SkinPhotoQualityStatus = 'idle' | 'checking' | 'good' | 'warn' | 'poor'

export interface SkinPhotoQualityResult {
  status: SkinPhotoQualityStatus
  issues: string[]
}

export interface CenterCropCameraProps {
  lang: LangCode
  selectedFile: File | null
  previewUrl: string
  onSelectFile: (file: File) => void
  onClear: () => void
  onQualityChange?: (q: SkinPhotoQualityResult) => void
}

const VALID_EXTENSIONS = new Set(['jpg', 'jpeg', 'png'])
const VALID_MIMES = new Set(['image/jpeg', 'image/jpg', 'image/png'])
const IDLE_QUALITY: SkinPhotoQualityResult = { status: 'idle', issues: [] }

function isValidSkinImage(file: File): boolean {
  const mime = (file.type || '').toLowerCase()
  if (VALID_MIMES.has(mime)) return true
  const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
  return VALID_EXTENSIONS.has(ext)
}

/**
 * Evaluates brightness, contrast, and Laplacian variance (sharpness)
 * strictly within the centered square crop (matching 224/256 center crop).
 */
function evaluateCenterSquareQuality(
  source: HTMLImageElement | HTMLVideoElement,
  srcW: number,
  srcH: number,
  ui: (typeof TRANSLATIONS)['en']['ui'],
): SkinPhotoQualityResult {
  if (srcW < 32 || srcH < 32) {
    return { status: 'idle', issues: [] }
  }

  const shortSide = Math.min(srcW, srcH)
  const cropSide = Math.max(32, Math.round(shortSide * (224 / 256)))
  const sx = Math.round((srcW - cropSide) / 2)
  const sy = Math.round((srcH - cropSide) / 2)

  const sampleSize = 112
  const canvas = document.createElement('canvas')
  canvas.width = sampleSize
  canvas.height = sampleSize
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return { status: 'idle', issues: [] }

  ctx.drawImage(source, sx, sy, cropSide, cropSide, 0, 0, sampleSize, sampleSize)
  const { data } = ctx.getImageData(0, 0, sampleSize, sampleSize)

  const n = sampleSize * sampleSize
  const lum = new Float32Array(n)
  let sum = 0
  for (let i = 0; i < n; i++) {
    const idx = i * 4
    const y = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2]
    lum[i] = y
    sum += y
  }
  const mean = sum / n

  let varSum = 0
  for (let i = 0; i < n; i++) {
    const diff = lum[i] - mean
    varSum += diff * diff
  }
  const stdDev = Math.sqrt(varSum / n)

  // 4-neighbor discrete Laplacian variance on center pixels
  let lapSum = 0
  let lapSqSum = 0
  let lapCount = 0
  for (let y = 1; y < sampleSize - 1; y++) {
    const row = y * sampleSize
    for (let x = 1; x < sampleSize - 1; x++) {
      const i = row + x
      const lap =
        lum[i - sampleSize] + lum[i + sampleSize] + lum[i - 1] + lum[i + 1] - 4 * lum[i]
      lapSum += lap
      lapSqSum += lap * lap
      lapCount++
    }
  }
  const lapMean = lapCount > 0 ? lapSum / lapCount : 0
  const lapVar = lapCount > 0 ? lapSqSum / lapCount - lapMean * lapMean : 0

  const issues: string[] = []
  let isPoor = false

  if (srcW < 160 || srcH < 160) {
    issues.push('Resolution too low — capture a sharper close-up of the skin spot.')
    isPoor = true
  }
  if (mean < 40) {
    issues.push(ui.qualityTooDark)
    isPoor = true
  } else if (mean < 52) {
    issues.push(ui.qualityTooDark)
  } else if (mean > 235) {
    issues.push(ui.qualityTooBright)
    isPoor = true
  } else if (mean > 218) {
    issues.push(ui.qualityTooBright)
  }
  if (stdDev < 8) {
    issues.push('No clear skin lesion detail or border detected — center the spot closely.')
    isPoor = true
  } else if (stdDev < 18) {
    issues.push(ui.qualityLowContrast)
  }
  if (lapVar < 10 || lapVar > 6000) {
    issues.push(ui.qualityBlurry)
    isPoor = true
  } else if (lapVar < 22) {
    issues.push(ui.qualityBlurry)
  }

  return {
    status: isPoor ? 'poor' : issues.length > 0 ? 'warn' : 'good',
    issues,
  }
}

export function CenterCropCamera({
  lang,
  selectedFile,
  previewUrl,
  onSelectFile,
  onClear,
  onQualityChange,
}: CenterCropCameraProps) {
  const t = TRANSLATIONS[lang].ui
  const inputRef = React.useRef<HTMLInputElement | null>(null)
  const videoRef = React.useRef<HTMLVideoElement | null>(null)
  const streamRef = React.useRef<MediaStream | null>(null)
  const liveObjectUrlsRef = React.useRef<string[]>([])

  const [isDragging, setIsDragging] = React.useState(false)
  const [cameraOpen, setCameraOpen] = React.useState(false)
  const [facingMode, setFacingMode] = React.useState<'environment' | 'user'>('environment')
  const [cameraReady, setCameraReady] = React.useState(false)
  const [errorMsg, setErrorMsg] = React.useState<string>('')
  const [quality, setQuality] = React.useState<SkinPhotoQualityResult>({ status: 'idle', issues: [] })

  const stopStreamOnly = React.useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop()
      }
      streamRef.current = null
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null
    }
  }, [])

  // Cleanup camera stream and any tracked temporary ObjectURLs on unmount
  React.useEffect(() => {
    const urls = liveObjectUrlsRef.current
    return () => {
      stopStreamOnly()
      for (const u of urls) {
        URL.revokeObjectURL(u)
      }
    }
  }, [stopStreamOnly])

  // Start / restart live camera stream when cameraOpen or facingMode changes
  React.useEffect(() => {
    if (!cameraOpen) {
      stopStreamOnly()
      return
    }

    let cancelled = false

    async function startCamera() {
      stopStreamOnly()
      if (!navigator.mediaDevices?.getUserMedia) {
        setErrorMsg(t.cameraError)
        setCameraOpen(false)
        setCameraReady(false)
        return
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 1080 },
            height: { ideal: 1080 },
          },
          audio: false,
        })
        if (cancelled) {
          for (const tr of stream.getTracks()) tr.stop()
          return
        }
        streamRef.current = stream
        if (videoRef.current) {
          videoRef.current.srcObject = stream
          await videoRef.current.play()
          if (!cancelled) {
            setErrorMsg('')
            setCameraReady(true)
          }
        }
      } catch {
        if (!cancelled) {
          setErrorMsg(t.cameraError)
          setCameraOpen(false)
          setCameraReady(false)
        }
      }
    }

    void startCamera()
    return () => {
      cancelled = true
      stopStreamOnly()
    }
  }, [cameraOpen, facingMode, stopStreamOnly, t.cameraError])

  // Periodic live quality check while camera is active
  React.useEffect(() => {
    if (!cameraOpen || !cameraReady) return
    const timer = window.setInterval(() => {
      const video = videoRef.current
      if (!video || video.readyState < 2) return
      setQuality(evaluateCenterSquareQuality(video, video.videoWidth, video.videoHeight, t))
    }, 650)
    return () => window.clearInterval(timer)
  }, [cameraOpen, cameraReady, t])

  // Run quality heuristics on uploaded/captured preview image
  React.useEffect(() => {
    if (cameraOpen || !previewUrl) return

    let cancelled = false
    const img = new Image()
    img.onload = () => {
      if (cancelled) return
      setQuality(evaluateCenterSquareQuality(img, img.naturalWidth, img.naturalHeight, t))
    }
    img.onerror = () => {
      if (!cancelled) setQuality({ status: 'idle', issues: [] })
    }
    img.src = previewUrl

    return () => {
      cancelled = true
    }
  }, [previewUrl, cameraOpen, t])

  const effectiveQuality: SkinPhotoQualityResult =
    !previewUrl && !cameraOpen ? IDLE_QUALITY : quality

  React.useEffect(() => {
    onQualityChange?.(effectiveQuality)
  }, [effectiveQuality, onQualityChange])

  const handleIncomingFile = (file: File | undefined | null) => {
    if (!file) return
    if (!isValidSkinImage(file)) {
      setErrorMsg(t.fileTypeError)
      return
    }
    setErrorMsg('')
    setCameraOpen(false)
    setCameraReady(false)
    onSelectFile(file)
  }

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    handleIncomingFile(e.target.files?.[0])
    e.target.value = ''
  }

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    setIsDragging(false)
    handleIncomingFile(e.dataTransfer.files?.[0])
  }

  const handleCapture = () => {
    const video = videoRef.current
    if (!video || video.videoWidth < 2 || video.videoHeight < 2) return

    const w = video.videoWidth
    const h = video.videoHeight
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    ctx.drawImage(video, 0, 0, w, h)
    canvas.toBlob(
      (blob) => {
        if (!blob) return
        const captured = new File([blob], `skin-capture-${Date.now()}.jpg`, {
          type: 'image/jpeg',
        })
        // Track a temporary verification ObjectURL if created; clean immediately after handoff
        const tempUrl = URL.createObjectURL(blob)
        liveObjectUrlsRef.current.push(tempUrl)
        URL.revokeObjectURL(tempUrl)
        liveObjectUrlsRef.current = liveObjectUrlsRef.current.filter((u) => u !== tempUrl)

        setCameraOpen(false)
        setCameraReady(false)
        setErrorMsg('')
        onSelectFile(captured)
      },
      'image/jpeg',
      0.92,
    )
  }

  const handleClear = () => {
    setErrorMsg('')
    setQuality({ status: 'idle', issues: [] })
    onClear()
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">{t.uploadTitle}</h3>
          <p className="text-xs text-slate-600 dark:text-slate-300">{t.uploadSubtitle}</p>
        </div>
        {selectedFile && !cameraOpen && (
          <span className="max-w-[200px] truncate rounded-full bg-teal-50 px-2.5 py-1 text-xs font-medium text-teal-800 border border-teal-200 dark:bg-teal-500/20 dark:text-teal-200 dark:border-teal-400/30">
            {selectedFile.name}
          </span>
        )}
      </div>

      {/* Main framing viewport: camera, preview, or dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault()
          setIsDragging(true)
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`relative overflow-hidden rounded-2xl border-2 transition-colors ${
          isDragging
            ? 'border-teal-500 bg-teal-50/80 dark:border-teal-400 dark:bg-teal-950/60'
            : cameraOpen || previewUrl
              ? 'border-teal-900/15 bg-slate-950 dark:border-white/15'
              : 'border-dashed border-teal-700/30 bg-white/75 hover:border-teal-600/60 dark:border-white/25 dark:bg-transparent dark:bg-gradient-to-br dark:from-white/8 dark:to-white/3 dark:hover:border-teal-400/60'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,.jpg,.jpeg,.png"
          onChange={handleInputChange}
          className="sr-only"
          aria-label={t.browseFiles}
        />

        {cameraOpen ? (
          <div className="relative aspect-square w-full max-h-[380px] mx-auto bg-slate-950">
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              className="h-full w-full object-cover"
            />
            <CropGuideOverlay label={t.cropGuideLabel} hint={t.cropGuideHint} />
          </div>
        ) : previewUrl ? (
          <div className="relative aspect-square w-full max-h-[380px] mx-auto bg-slate-950">
            <img
              src={previewUrl}
              alt={t.cropGuideLabel}
              className="h-full w-full object-contain"
            />
            <CropGuideOverlay label={t.cropGuideLabel} hint={t.cropGuideHint} />
            <button
              type="button"
              onClick={handleClear}
              aria-label={t.clearPhoto}
              className="absolute right-3 top-3 z-20 inline-flex items-center gap-1 rounded-xl bg-slate-900/80 px-2.5 py-1.5 text-xs font-semibold text-white backdrop-blur hover:bg-red-600 transition-colors cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {t.clearPhoto}
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="flex min-h-[240px] w-full flex-col items-center justify-center gap-3 px-6 py-8 text-center cursor-pointer"
          >
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-teal-50 text-teal-700 border border-teal-200/80 dark:bg-teal-500/20 dark:text-teal-300 dark:border-teal-400/30 shadow-sm">
              <Upload className="h-6 w-6" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-semibold text-slate-800 dark:text-white">
                {isDragging ? t.dragActive : t.dropPrompt}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-300">{t.cropGuideHint}</p>
            </div>
          </button>
        )}
      </div>

      {/* Action buttons row */}
      <div className="flex flex-wrap items-center gap-2">
        {cameraOpen ? (
          <>
            <Button
              type="button"
              onClick={handleCapture}
              disabled={!cameraReady}
              className="flex-1 min-w-[140px]"
            >
              <Camera className="h-4 w-4" />
              {t.capturePhoto}
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setCameraReady(false)
                setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'))
              }}
            >
              <RefreshCw className="h-4 w-4" />
              {t.switchCamera}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setCameraOpen(false)
                setCameraReady(false)
              }}
            >
              <X className="h-4 w-4" />
              {t.closeCamera}
            </Button>
          </>
        ) : (
          <>
            <Button
              type="button"
              variant="secondary"
              onClick={() => inputRef.current?.click()}
              className="flex-1 min-w-[140px]"
            >
              <Upload className="h-4 w-4" />
              {t.browseFiles}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setErrorMsg('')
                setCameraOpen(true)
              }}
              className="flex-1 min-w-[140px]"
            >
              <Camera className="h-4 w-4" />
              {t.openCamera}
            </Button>
          </>
        )}
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs font-medium text-red-800 dark:border-red-400/35 dark:bg-red-950/60 dark:text-red-200"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Center-crop skin photo quality gate */}
      {(previewUrl || cameraOpen) && effectiveQuality.status !== 'idle' && (
        <div
          data-testid="photo-quality-badge"
          className={`rounded-xl border px-3 py-2.5 text-xs ${
            effectiveQuality.status === 'good'
              ? 'border-emerald-200 bg-emerald-50/90 text-emerald-900 dark:border-emerald-400/35 dark:bg-emerald-950/55 dark:text-emerald-100'
              : effectiveQuality.status === 'poor'
                ? 'border-red-300 bg-red-50/95 text-red-900 dark:border-red-400/45 dark:bg-red-950/70 dark:text-red-100'
                : effectiveQuality.status === 'warn'
                  ? 'border-amber-200 bg-amber-50/90 text-amber-900 dark:border-amber-400/35 dark:bg-amber-950/55 dark:text-amber-100'
                  : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-white/15 dark:bg-white/8 dark:text-slate-200'
          }`}
        >
          <div className="flex items-center gap-1.5 font-semibold">
            {effectiveQuality.status === 'good' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
            ) : (
              <AlertTriangle
                className={`h-4 w-4 shrink-0 ${
                  effectiveQuality.status === 'poor'
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-amber-600 dark:text-amber-400'
                }`}
              />
            )}
            <span>
              {effectiveQuality.status === 'poor'
                ? 'Retake Recommended · Poor Skin Photo Quality'
                : t.qualityTitle}
            </span>
          </div>
          {effectiveQuality.status === 'checking' && <p className="mt-1">{t.qualityChecking}</p>}
          {effectiveQuality.status === 'good' && <p className="mt-1">{t.qualityGood}</p>}
          {(effectiveQuality.status === 'warn' || effectiveQuality.status === 'poor') && (
            <ul className="mt-1 list-disc space-y-0.5 pl-4">
              {effectiveQuality.issues.map((issue) => (
                <li key={issue}>{issue}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}

function CropGuideOverlay({ label, hint }: { label: string; hint: string }) {
  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
      {/* Subtle darkened outer vignette around the 224/256 center square */}
      <div
        className="relative flex aspect-square w-[72%] max-w-[244px] flex-col items-center justify-between rounded-2xl border-2 border-dashed border-teal-300 shadow-[0_0_0_9999px_rgba(2,6,23,0.34)]"
        aria-hidden="true"
      >
        <span className="mt-2 rounded-full bg-slate-950/75 px-2.5 py-0.5 text-[10px] font-semibold tracking-wide text-teal-200 backdrop-blur">
          {label}
        </span>
        {/* Center reticle cross */}
        <div className="h-5 w-5 rounded-full border border-teal-300/80 bg-teal-400/15" />
        <span className="mb-2 max-w-[90%] rounded-lg bg-slate-950/70 px-2 py-0.5 text-center text-[10px] text-white/90">
          {hint}
        </span>
      </div>
    </div>
  )
}
