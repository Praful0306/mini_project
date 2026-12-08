import * as React from 'react'
import L from 'leaflet'
import {
  AlertTriangle,
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  CheckCircle2,
  ExternalLink,
  Hospital,
  LocateFixed,
  Map as MapIcon,
  MapPin,
  Navigation,
  Phone,
  Search,
  Sparkles,
  Sun,
  Trash2,
} from 'lucide-react'
import { Badge, Button, Card, Input } from '@/components/ui/primitives'
import { TRANSLATIONS } from '@/data/translations'
import { removeSavedDoctor, saveDoctor } from '@/lib/vaultStore'
import type {
  AppUser,
  HospitalPlace,
  HospitalsResponse,
  LangCode,
  SavedDoctorRecord,
} from '@/types/app'

export interface DermatologistPageProps {
  user: AppUser
  lang: LangCode
  savedDoctors: SavedDoctorRecord[]
  onDoctorSaved: (doc: SavedDoctorRecord) => void
  onDoctorRemoved: (id: string) => void
  externalSearchRequest?: { city: string; radiusKm: number; nonce: number } | null
  onBackDashboard?: () => void
}

type DoctorFilter = 'nearest' | 'clinics' | 'hospitals'

const RADIUS_OPTIONS = [2, 5, 10, 15, 25, 50] as const

const PARTNER_BANNER_COPY: Record<
  LangCode,
  {
    eyebrow: string
    title: string
    subtitle: string
    caption: string
  }
> = {
  en: {
    eyebrow: '02 · Specialist Care Network',
    title: 'Verified OpenStreetMap Clinic Directory',
    subtitle: 'Verified OpenStreetMap Clinic Directory · Save preferred specialists directly to your Vault',
    caption: 'Illustrative dermatology suite & specialist directory view',
  },
  hi: {
    eyebrow: '02 · विशेषज्ञ देखभाल नेटवर्क',
    title: 'सत्यापित OpenStreetMap क्लिनिक डायरेक्टरी',
    subtitle: 'सत्यापित OpenStreetMap क्लिनिक डायरेक्टरी · अपने पसंदीदा विशेषज्ञों को सीधे वॉल्ट में सहेजें',
    caption: 'उदाहरणात्मक डर्मेटोलॉजी क्लिनिक और विशेषज्ञ दृश्य',
  },
  kn: {
    eyebrow: '02 · ತಜ್ಞ ಆರೈಕೆ ಜಾಲ',
    title: 'ಪರಿಶೀಲಿಸಿದ OpenStreetMap ಕ್ಲಿನಿಕ್ ಪಟ್ಟಿ',
    subtitle: 'ಪರಿಶೀಲಿಸಿದ OpenStreetMap ಕ್ಲಿನಿಕ್ ಪಟ್ಟಿ · ನೆಚ್ಚಿನ ತಜ್ಞರನ್ನು ನೇರವಾಗಿ ನಿಮ್ಮ ವಾಲ್ಟ್‌ಗೆ ಉಳಿಸಿ',
    caption: 'ಉದಾಹರಣಾತ್ಮಕ ಚರ್ಮರೋಗ ಕ್ಲಿನಿಕ್ ಮತ್ತು ತಜ್ಞರ ಪ್ರದರ್ಶನ',
  },
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function buildDirectionsUrl(lat: number, lon: number, name: string): string {
  const q = encodeURIComponent(`${name} @${lat},${lon}`)
  return `https://www.google.com/maps/search/?api=1&query=${q}`
}

export function DermatologistPage({
  user,
  lang,
  savedDoctors,
  onDoctorSaved,
  onDoctorRemoved,
  externalSearchRequest,
  onBackDashboard,
}: DermatologistPageProps) {
  const t = TRANSLATIONS[lang].ui
  const banner = PARTNER_BANNER_COPY[lang]

  const [city, setCity] = React.useState('')
  const [radiusKm, setRadiusKm] = React.useState<number>(15)
  const [filter, setFilter] = React.useState<DoctorFilter>('nearest')
  const [loading, setLoading] = React.useState(false)
  const [locating, setLocating] = React.useState(false)
  const [errorMsg, setErrorMsg] = React.useState('')
  const [center, setCenter] = React.useState<{ lat: number; lon: number; label?: string } | null>(null)
  const [lastSearchSource, setLastSearchSource] = React.useState<{ city?: string; lat?: number; lon?: number } | null>(null)
  const [places, setPlaces] = React.useState<HospitalPlace[]>([])
  const [showMap, setShowMap] = React.useState(false)
  const [mapOffline, setMapOffline] = React.useState(false)
  const [savingName, setSavingName] = React.useState<string | null>(null)
  const [uvInfo, setUvInfo] = React.useState<{ current: number; max: number } | null>(null)

  const mapContainerRef = React.useRef<HTMLDivElement | null>(null)
  const mapInstanceRef = React.useRef<L.Map | null>(null)
  const lastExternalNonceRef = React.useRef<number>(0)
  const searchReqIdRef = React.useRef<number>(0)

  const filteredPlaces = React.useMemo(() => {
    const withinDistance = places.filter((p) => p.skin && p.km <= radiusKm)
    if (filter === 'clinics') {
      return withinDistance.filter((p) => !p.isHospital).sort((a, b) => a.km - b.km)
    }
    if (filter === 'hospitals') {
      return withinDistance.filter((p) => Boolean(p.isHospital)).sort((a, b) => a.km - b.km)
    }
    return withinDistance.sort((a, b) => a.km - b.km)
  }, [places, filter, radiusKm])

  const fetchHospitals = async (payload: { city?: string; lat?: number; lon?: number; radiusKm?: number }) => {
    const activeRadius = payload.radiusKm ?? radiusKm
    const reqId = ++searchReqIdRef.current
    setLoading(true)
    setErrorMsg('')
    setLastSearchSource({
      ...(payload.city ? { city: payload.city } : {}),
      ...(typeof payload.lat === 'number' && typeof payload.lon === 'number'
        ? { lat: payload.lat, lon: payload.lon }
        : {}),
    })
    try {
      const res = await fetch('/hospitals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, radiusKm: activeRadius }),
      })
      const data = (await res.json()) as HospitalsResponse & { error?: string }
      if (!res.ok) {
        throw new Error(data.error || t.mapOfflineFallback)
      }
      if (reqId !== searchReqIdRef.current) return
      setCenter({ lat: data.lat, lon: data.lon, label: data.locationLabel || payload.city || t.useGpsBtn })
      setPlaces(data.places)
      setShowMap(true)
      // Free keyless Open-Meteo UV index lookup for sun-linked skin lesion protection (never blocks clinic results)
      setUvInfo(null)
      fetch(
        `https://api.open-meteo.com/v1/forecast?latitude=${data.lat}&longitude=${data.lon}&current=uv_index&daily=uv_index_max&forecast_days=1`,
      )
        .then((r) => (r.ok ? r.json() : null))
        .then((uvJson: { current?: { uv_index?: number }; daily?: { uv_index_max?: number[] } } | null) => {
          if (reqId !== searchReqIdRef.current || !uvJson) return
          const cur = Number(uvJson.current?.uv_index)
          const mx = Number(uvJson.daily?.uv_index_max?.[0])
          if (!Number.isNaN(cur) || !Number.isNaN(mx)) {
            setUvInfo({
              current: Number.isNaN(cur) ? 0 : cur,
              max: Number.isNaN(mx) ? 0 : mx,
            })
          }
        })
        .catch(() => {})
    } catch (err) {
      if (reqId === searchReqIdRef.current) {
        setErrorMsg(err instanceof Error ? err.message : t.mapOfflineFallback)
      }
    } finally {
      if (reqId === searchReqIdRef.current) {
        setLoading(false)
      }
    }
  }

  const handleRadiusChange = (nextRadius: number) => {
    setRadiusKm(nextRadius)
    if (lastSearchSource) {
      void fetchHospitals({ ...lastSearchSource, radiusKm: nextRadius })
    } else if (city.trim()) {
      void fetchHospitals({ city: city.trim(), radiusKm: nextRadius })
    }
  }

  React.useEffect(() => {
    if (
      externalSearchRequest &&
      externalSearchRequest.nonce > 0 &&
      externalSearchRequest.nonce !== lastExternalNonceRef.current &&
      externalSearchRequest.city.trim()
    ) {
      lastExternalNonceRef.current = externalSearchRequest.nonce
      setCity(externalSearchRequest.city)
      setRadiusKm(externalSearchRequest.radiusKm)
      void fetchHospitals({
        city: externalSearchRequest.city.trim(),
        radiusKm: externalSearchRequest.radiusKm,
      })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalSearchRequest])

  const handleCitySearch = (e: React.FormEvent) => {
    e.preventDefault()
    const trimmed = city.trim()
    if (!trimmed) {
      setErrorMsg(t.cityRequiredError)
      return
    }
    void fetchHospitals({ city: trimmed, radiusKm })
  }

  const handleUseGps = () => {
    if (!navigator.geolocation) {
      setErrorMsg(t.gpsDeniedError)
      return
    }
    setLocating(true)
    setErrorMsg('')
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false)
        void fetchHospitals({
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
          radiusKm,
        })
      },
      () => {
        setLocating(false)
        setErrorMsg(t.gpsDeniedError)
      },
      { enableHighAccuracy: true, timeout: 10000 },
    )
  }

  const findSavedMatch = (place: HospitalPlace): SavedDoctorRecord | undefined =>
    savedDoctors.find(
      (d) =>
        d.name === place.name ||
        (Math.abs(d.lat - place.lat) < 0.0002 && Math.abs(d.lon - place.lon) < 0.0002),
    )

  const handleToggleSaveDoctor = async (place: HospitalPlace) => {
    if (savingName) return
    const existing = findSavedMatch(place)
    setSavingName(place.name)
    try {
      if (existing) {
        await removeSavedDoctor(user, existing.id)
        onDoctorRemoved(existing.id)
      } else {
        const cleanPhone = (place.phone || '').trim().slice(0, 50)
        const saved = await saveDoctor(user, {
          name: place.name.slice(0, 150),
          lat: place.lat,
          lon: place.lon,
          skin: Boolean(place.skin),
          ...(cleanPhone ? { phone: cleanPhone } : {}),
        })
        onDoctorSaved(saved)
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.gpsDeniedError)
    } finally {
      setSavingName(null)
    }
  }

  const handleRemoveSaved = async (id: string) => {
    try {
      await removeSavedDoctor(user, id)
      onDoctorRemoved(id)
    } catch {
      // Ignore transient remove error
    }
  }

  // Initialize / update Leaflet map when visible and center exists
  React.useEffect(() => {
    if (!showMap || !center || !mapContainerRef.current) {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove()
        mapInstanceRef.current = null
      }
      return
    }

    setMapOffline(false)
    if (mapInstanceRef.current) {
      mapInstanceRef.current.remove()
      mapInstanceRef.current = null
    }

    const map = L.map(mapContainerRef.current, {
      center: [center.lat, center.lon],
      zoom: 13,
      scrollWheelZoom: false,
    })
    mapInstanceRef.current = map

    const tileLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    })
    tileLayer.on('tileerror', () => {
      setMapOffline(true)
    })
    tileLayer.addTo(map)

    const bounds = L.latLngBounds([[center.lat, center.lon]])

    // Matched Distance Radius Ring
    L.circle([center.lat, center.lon], {
      radius: radiusKm * 1000,
      color: '#14b8a6',
      weight: 1.5,
      dashArray: '6 6',
      fillColor: '#14b8a6',
      fillOpacity: 0.06,
    }).addTo(map)

    // User location pin
    L.circleMarker([center.lat, center.lon], {
      radius: 9,
      color: '#ffffff',
      weight: 2.5,
      fillColor: '#0d9488',
      fillOpacity: 1,
    })
      .bindPopup(
        `<strong>${escapeHtml(center.label || city.trim() || t.useGpsBtn)}</strong><br/><span style="font-size:11px;color:#475569">Search center · ${radiusKm} km radius</span>`,
      )
      .addTo(map)

    // Verified dermatology clinic & dermatology-department hospital pins
    for (const place of filteredPlaces) {
      const marker = L.circleMarker([place.lat, place.lon], {
        radius: 8,
        color: '#ffffff',
        weight: 2,
        fillColor: place.isHospital ? '#f59e0b' : '#14b8a6',
        fillOpacity: 0.95,
      })
      const badge = place.specialtyType || (place.isHospital ? t.hospitalBadge : t.skinBadge)
      const addrHtml = place.address
        ? `<br/><span style="font-size:11px;color:#64748b">${escapeHtml(place.address)}</span>`
        : ''
      marker
        .bindPopup(
          `<div style="min-width:170px"><strong>${escapeHtml(place.name)}</strong><br/><span style="font-size:12px;color:#0f766e;font-weight:600">${escapeHtml(badge)} · ${place.km.toFixed(1)} ${escapeHtml(t.kmAway)}</span>${addrHtml}</div>`,
        )
        .addTo(map)
      bounds.extend([place.lat, place.lon])
    }

    if (filteredPlaces.length > 0) {
      map.fitBounds(bounds.pad(0.18), { maxZoom: 14 })
    }

    return () => {
      map.remove()
      mapInstanceRef.current = null
    }
  }, [showMap, center, filteredPlaces, radiusKm, city, t.hospitalBadge, t.kmAway, t.skinBadge, t.useGpsBtn])

  const fallbackMapsUrl = center
    ? `https://www.google.com/maps/search/dermatologist/@${center.lat},${center.lon},13z`
    : `https://www.google.com/maps/search/dermatologist+near+${encodeURIComponent(city.trim() || 'me')}`

  return (
    <div className="space-y-6">
      {/* Editorial Clinical Partner Showcase Banner */}
      <Card className="overflow-hidden p-0 border border-teal-900/12 dark:border-white/15">
        <div className="grid items-center gap-0 md:grid-cols-12">
          <div className="space-y-2.5 p-5 sm:p-6 md:col-span-7">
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
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-teal-700 dark:text-teal-300">
              {banner.eyebrow}
            </p>
            <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white sm:text-xl">
              {banner.title}
            </h2>
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {banner.subtitle}
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <div className="flex -space-x-2.5">
                <img
                  src="/images/doctor-specialist-1.webp"
                  alt="Senior female dermatologist specialist portrait"
                  width={720}
                  height={964}
                  loading="lazy"
                  decoding="async"
                  className="h-10 w-10 rounded-full object-cover object-top ring-2 ring-white dark:ring-[#060d0f]"
                />
                <img
                  src="/images/doctor-specialist-2.webp"
                  alt="Senior male dermatologist specialist portrait"
                  width={720}
                  height={964}
                  loading="lazy"
                  decoding="async"
                  className="h-10 w-10 rounded-full object-cover object-top ring-2 ring-white dark:ring-[#060d0f]"
                />
              </div>
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {banner.caption}
              </span>
            </div>
          </div>

          <div className="relative h-40 w-full overflow-hidden bg-slate-950 md:col-span-5 md:h-full md:min-h-[176px]">
            <img
              src="/images/clinic-sanctuary.webp"
              alt="Modern luxury dermatology clinic sanctuary interior"
              width={1280}
              height={714}
              loading="lazy"
              decoding="async"
              className="h-full w-full object-cover object-center"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent md:bg-gradient-to-r md:from-black/55 md:via-black/15 md:to-transparent"
            />
          </div>
        </div>
      </Card>

      {/* Saved My Doctors Strip */}
      <Card className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BookmarkCheck className="h-5 w-5 text-teal-700 dark:text-teal-300" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">{t.savedDoctorsHeading}</h2>
            <Badge variant="default">{savedDoctors.length}</Badge>
          </div>
        </div>

        {savedDoctors.length === 0 ? (
          <p className="text-sm text-slate-600 dark:text-slate-300">{t.noSavedDoctors}</p>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {savedDoctors.map((doc) => (
              <div
                key={doc.id}
                className="flex flex-col justify-between gap-3 rounded-xl border border-teal-900/12 bg-white/85 p-3.5 dark:border-white/15 dark:bg-white/8"
              >
                <div className="space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white leading-snug">{doc.name}</h3>
                    <button
                      type="button"
                      onClick={() => handleRemoveSaved(doc.id)}
                      aria-label={`${t.removeDoctorBtn} ${doc.name}`}
                      className="rounded-lg p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/20 dark:hover:text-red-300 transition-colors cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  <Badge variant={doc.skin ? 'high' : 'neutral'}>
                    {doc.skin ? t.skinBadge : t.hospitalBadge}
                  </Badge>
                </div>

                <div className="flex flex-wrap gap-2">
                  {doc.phone && (
                    <a
                      href={`tel:${doc.phone}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-white/18 dark:bg-white/10 dark:text-white dark:hover:bg-white/18"
                    >
                      <Phone className="h-3.5 w-3.5 text-teal-700 dark:text-teal-300" />
                      {t.callBtn}
                    </a>
                  )}
                  <a
                    href={buildDirectionsUrl(doc.lat, doc.lon, doc.name)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500"
                  >
                    <Navigation className="h-3.5 w-3.5" />
                    {t.directionsBtn}
                  </a>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Search & Filter Panel */}
      <Card className="space-y-4">
        <div className="space-y-1">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">{t.doctorsTitle}</h2>
          <p className="text-sm text-slate-600 dark:text-slate-300">{t.doctorsSubtitle}</p>
        </div>

        <form onSubmit={handleCitySearch} className="flex flex-col gap-2.5 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder={t.searchCityPlaceholder}
              className="pl-9"
              aria-label={t.searchCityPlaceholder}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={loading || locating}>
              <Search className="h-4 w-4" />
              {t.searchCityBtn}
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={loading || locating}
              onClick={handleUseGps}
            >
              <LocateFixed className="h-4 w-4" />
              {locating ? t.locatingGps : t.useGpsBtn}
            </Button>
            {center && (
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowMap((v) => !v)}
              >
                <MapIcon className="h-4 w-4" />
                {showMap ? t.toggleMapHide : t.toggleMapShow}
              </Button>
            )}
          </div>
        </form>

        {/* Strict Dermatology Filter & Distance Radius Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Dermatology facility filters">
            {(
              [
                { id: 'nearest', label: t.filterAll },
                { id: 'clinics', label: t.filterDermatologists },
                { id: 'hospitals', label: t.filterHospitals },
              ] as const
            ).map((chip) => {
              const active = filter === chip.id
              return (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setFilter(chip.id)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-gradient-to-r from-teal-700 to-emerald-600 text-white shadow-sm dark:from-teal-500 dark:to-emerald-500'
                      : 'border border-slate-200 bg-white/90 text-slate-700 hover:bg-teal-50 dark:border-white/15 dark:bg-white/8 dark:text-slate-200 dark:hover:bg-white/15'
                  }`}
                >
                  {chip.id === 'nearest' && <Sparkles className="h-3.5 w-3.5" />}
                  {chip.label}
                </button>
              )
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Max distance radius">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mr-1">
              Radius:
            </span>
            {RADIUS_OPTIONS.map((kmOpt) => (
              <button
                key={kmOpt}
                type="button"
                data-testid={`radius-${kmOpt}km`}
                onClick={() => handleRadiusChange(kmOpt)}
                className={`rounded-full px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                  radiusKm === kmOpt
                    ? 'bg-teal-600 text-white shadow-xs'
                    : 'border border-slate-200 bg-white/80 text-slate-700 hover:bg-teal-50 dark:border-white/15 dark:bg-white/6 dark:text-slate-300 dark:hover:bg-white/14'
                }`}
              >
                {kmOpt} km
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-teal-500/25 bg-teal-500/10 px-3 py-2 text-xs text-teal-800 dark:text-teal-200">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-teal-600 dark:text-teal-300" aria-hidden="true" />
          <span>
            <strong>Dermatology &amp; Major Hospital Filter Active:</strong> Shows skin clinics &amp; multispecialty/general hospitals (excludes eye, dental, ortho, pediatric, vet &amp; salon shops).
            {center
              ? ` Showing ${filteredPlaces.length} verified checkup location(s) within ${radiusKm} km of ${center.label || 'your location'}, sorted nearest first.`
              : ` Results dynamically filter strictly within ${radiusKm} km of your searched location.`}
          </span>
        </div>

        {uvInfo && center && (
          <div
            data-testid="uv-advisory-card"
            className={`flex flex-wrap items-center gap-2 rounded-xl border px-3 py-2 text-xs ${
              uvInfo.max >= 6
                ? 'border-amber-400/40 bg-amber-500/12 text-amber-900 dark:text-amber-200'
                : 'border-emerald-400/35 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200'
            }`}
          >
            <Sun className="h-4 w-4 shrink-0 text-amber-500" aria-hidden="true" />
            <span>
              <strong>Skin UV Risk ({center.label}):</strong> Current UV{' '}
              <strong>{uvInfo.current.toFixed(1)}</strong> · Today&apos;s Peak{' '}
              <strong>{uvInfo.max.toFixed(1)}</strong> —{' '}
              {uvInfo.max >= 6
                ? 'High UV exposure risks worsening pigmented/actinic spots; wear SPF 30+ and shade 11am–3pm.'
                : uvInfo.max >= 3
                  ? 'Moderate UV; apply SPF 30+ on exposed lesions during midday.'
                  : 'Low UV; continue routine sun protection on healing skin spots.'}
            </span>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800 dark:border-red-400/35 dark:bg-red-950/60 dark:text-red-200"
          >
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
              <span>{errorMsg}</span>
            </div>
            <a
              href={fallbackMapsUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-red-900 dark:text-red-100 underline"
            >
              {t.openGoogleMapsFallback}
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        )}

        {/* Collapsible Leaflet Map */}
        {showMap && center && (
          <div className="space-y-2">
            {mapOffline && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900 dark:border-amber-400/35 dark:bg-amber-950/60 dark:text-amber-200">
                <span>{t.mapOfflineFallback}</span>
                <a
                  href={fallbackMapsUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-semibold underline"
                >
                  {t.openGoogleMapsFallback}
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            )}
            <div
              ref={mapContainerRef}
              className="h-[300px] w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 dark:border-white/18 dark:bg-slate-900 z-0"
            />
          </div>
        )}
      </Card>

      {/* Results List */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900 dark:text-white">{t.resultsHeading}</h3>
          {loading && <span className="text-xs font-medium text-teal-700 dark:text-teal-300">{t.searchingPlaces}</span>}
        </div>

        {!loading && places.length === 0 ? (
          <Card className="py-10 text-center space-y-2">
            <MapPin className="mx-auto h-8 w-8 text-teal-700/70 dark:text-teal-300/80" />
            <p className="text-sm text-slate-600 dark:text-slate-300 max-w-md mx-auto">{t.noResultsYet}</p>
          </Card>
        ) : !loading && filteredPlaces.length === 0 ? (
          <Card className="py-8 text-center">
            <p className="text-sm text-slate-600 dark:text-slate-300">{t.noFilteredResults}</p>
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
            {filteredPlaces.map((place) => {
              const savedMatch = findSavedMatch(place)
              const isSaving = savingName === place.name
              return (
                <Card
                  key={`${place.name}-${place.lat}-${place.lon}`}
                  className={`flex flex-col justify-between gap-4 border ${
                    place.skin ? 'border-teal-500/40 dark:border-teal-400/45' : ''
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <h4 className="text-base font-bold text-slate-900 dark:text-white leading-snug">
                        {place.name}
                      </h4>
                      <Badge variant={place.isHospital ? 'moderate' : 'low'}>
                        {place.isHospital ? (
                          <Hospital className="h-3 w-3" />
                        ) : (
                          <Sparkles className="h-3 w-3" />
                        )}
                        {place.specialtyType || (place.isHospital ? t.hospitalBadge : t.skinBadge)}
                      </Badge>
                    </div>

                    {place.address && (
                      <p className="text-xs text-slate-500 dark:text-slate-400">{place.address}</p>
                    )}

                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
                      <span className="inline-flex items-center gap-1 font-semibold text-teal-800 dark:text-teal-300">
                        <MapPin className="h-3.5 w-3.5" />
                        {place.km.toFixed(1)} {t.kmAway}
                        {center?.label ? ` from ${center.label}` : ''}
                      </span>
                      {place.phone && (
                        <span className="inline-flex items-center gap-1">
                          <Phone className="h-3.5 w-3.5 text-slate-400" />
                          {place.phone}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {place.phone && (
                      <a
                        href={`tel:${place.phone}`}
                        className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-white/18 dark:bg-white/10 dark:text-white dark:hover:bg-white/18"
                      >
                        <Phone className="h-3.5 w-3.5 text-teal-700 dark:text-teal-300" />
                        {t.callBtn}
                      </a>
                    )}
                    <a
                      href={buildDirectionsUrl(place.lat, place.lon, place.name)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-teal-700 px-3 text-xs font-semibold text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500"
                    >
                      <Navigation className="h-3.5 w-3.5" />
                      {t.directionsBtn}
                    </a>
                    <Button
                      type="button"
                      size="sm"
                      variant={savedMatch ? 'secondary' : 'outline'}
                      disabled={isSaving}
                      onClick={() => handleToggleSaveDoctor(place)}
                      className="ml-auto h-9"
                    >
                      {savedMatch ? (
                        <>
                          <BookmarkCheck className="h-3.5 w-3.5 text-teal-700 dark:text-teal-300" />
                          {t.savedDoctorBtn}
                        </>
                      ) : (
                        <>
                          <Bookmark className="h-3.5 w-3.5" />
                          {t.saveDoctorBtn}
                        </>
                      )}
                    </Button>
                  </div>
                </Card>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
