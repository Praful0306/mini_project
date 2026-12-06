import * as React from 'react'
import { Columns2, Layers } from 'lucide-react'
import { TRANSLATIONS } from '@/data/translations'
import type { LangCode } from '@/types/app'

export interface GradCamCompareProps {
  shownSrc: string
  heatSrc: string
  lang: LangCode
}

export function GradCamCompare({ shownSrc, heatSrc, lang }: GradCamCompareProps) {
  const t = TRANSLATIONS[lang].ui
  const [mode, setMode] = React.useState<'side-by-side' | 'overlay'>('side-by-side')
  const [opacity, setOpacity] = React.useState(65)

  return (
    <div className="rounded-2xl border border-teal-900/12 bg-white/75 p-4 space-y-3 dark:border-white/15 dark:bg-white/6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-semibold text-slate-900 dark:text-white">{t.gradCamTitle}</h4>
          <p className="text-xs text-slate-600 dark:text-slate-300">{t.gradCamSubtitle}</p>
        </div>

        <div
          role="tablist"
          aria-label={t.gradCamTitle}
          className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200 dark:bg-white/8 dark:border-white/12"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'side-by-side'}
            onClick={() => setMode('side-by-side')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              mode === 'side-by-side'
                ? 'bg-teal-700 text-white shadow-sm dark:bg-teal-600'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
            }`}
          >
            <Columns2 className="h-3.5 w-3.5" />
            {t.modeSideBySide}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'overlay'}
            onClick={() => setMode('overlay')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              mode === 'overlay'
                ? 'bg-teal-700 text-white shadow-sm dark:bg-teal-600'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            {t.modeOverlay}
          </button>
        </div>
      </div>

      {mode === 'side-by-side' ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <figure className="space-y-1.5">
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-950 aspect-square dark:border-white/15">
              <img
                src={shownSrc}
                alt={t.cropLabel}
                className="h-full w-full object-cover"
              />
            </div>
            <figcaption className="text-center text-xs font-medium text-slate-600 dark:text-slate-300">
              {t.cropLabel}
            </figcaption>
          </figure>
          <figure className="space-y-1.5">
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-950 aspect-square dark:border-white/15">
              <img
                src={heatSrc}
                alt={t.heatmapLabel}
                className="h-full w-full object-cover"
              />
            </div>
            <figcaption className="text-center text-xs font-medium text-slate-600 dark:text-slate-300">
              {t.heatmapLabel}
            </figcaption>
          </figure>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="relative mx-auto aspect-square w-full max-w-[280px] overflow-hidden rounded-xl border border-slate-200 bg-slate-950 dark:border-white/15">
            <img
              src={shownSrc}
              alt={t.cropLabel}
              className="h-full w-full object-cover"
            />
            <img
              src={heatSrc}
              alt={t.heatmapLabel}
              style={{ opacity: opacity / 100 }}
              className="pointer-events-none absolute inset-0 h-full w-full object-cover transition-opacity duration-75"
            />
          </div>
          <div className="mx-auto max-w-[300px] space-y-1">
            <div className="flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-200">
              <label htmlFor="gradcam-opacity-slider">{t.overlayOpacityLabel}</label>
              <span className="tabular-nums font-semibold text-teal-700 dark:text-teal-300">{opacity}%</span>
            </div>
            <input
              id="gradcam-opacity-slider"
              type="range"
              min={0}
              max={100}
              value={opacity}
              onChange={(e) => setOpacity(Number(e.target.value))}
              className="w-full accent-teal-600 dark:accent-teal-400 cursor-pointer"
            />
          </div>
        </div>
      )}
    </div>
  )
}
