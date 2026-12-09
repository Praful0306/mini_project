import * as React from 'react'
import { Download, ExternalLink, FileText, X } from 'lucide-react'
import { Button } from '@/components/ui/primitives'
import {
  dataUrlToBlobUrl,
  downloadReportFile,
  isPdfReport,
  openReportInNewTab,
} from '@/lib/reportFile'

export interface HospitalReportModalProps {
  open: boolean
  reportUrl: string
  reportName?: string
  reportMime?: string
  onClose: () => void
}

export function HospitalReportModal({
  open,
  reportUrl,
  reportName,
  reportMime,
  onClose,
}: HospitalReportModalProps) {
  const blobInfo = React.useMemo(
    () => (open && reportUrl ? dataUrlToBlobUrl(reportUrl) : null),
    [open, reportUrl],
  )
  const viewerUrl = blobInfo?.url || ''
  const pdf = isPdfReport(reportUrl, reportName, reportMime)

  React.useEffect(() => {
    return () => {
      blobInfo?.revoke()
    }
  }, [blobInfo])

  React.useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open || !reportUrl) return null

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={reportName || 'Hospital Report Preview'}
      data-testid="hospital-report-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex h-[85vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-teal-500/35 bg-white shadow-2xl dark:bg-[#071112]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 dark:border-white/12">
          <div className="flex min-w-0 items-center gap-2">
            <FileText className="h-4 w-4 shrink-0 text-teal-700 dark:text-teal-300" />
            <h3 className="truncate text-sm font-bold text-slate-900 dark:text-white">
              {reportName || 'Uploaded Hospital Report'}
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => openReportInNewTab(reportUrl)}
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>Open in New Tab</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => downloadReportFile(reportUrl, reportName)}
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download</span>
            </Button>
            <button
              type="button"
              aria-label="Close report preview"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-white/12 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto bg-slate-100 p-3 dark:bg-[#030709]">
          {pdf ? (
            viewerUrl ? (
              <iframe
                src={viewerUrl}
                title={reportName || 'Hospital Report PDF'}
                className="h-full w-full rounded-xl border border-slate-200 bg-white dark:border-white/12"
              />
            ) : null
          ) : (
            <div className="flex h-full items-center justify-center">
              <img
                src={viewerUrl || reportUrl}
                alt={reportName || 'Uploaded hospital report'}
                className="max-h-full max-w-full rounded-xl object-contain shadow-md"
              />
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
