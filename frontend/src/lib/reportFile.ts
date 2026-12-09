const MAX_REPORT_BYTES = 4 * 1024 * 1024
const ALLOWED_REPORT_MIMES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
])

export interface EncodedReportFile {
  name: string
  dataUrl: string
  mime: string
}

export async function readReportFileAsDataUrl(file: File): Promise<EncodedReportFile> {
  const rawMime = (file.type || '').toLowerCase()
  const mime =
    rawMime === 'image/jpg'
      ? 'image/jpeg'
      : rawMime || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : '')

  if (!ALLOWED_REPORT_MIMES.has(mime)) {
    throw new Error('Unsupported hospital report format. Please upload a PDF, JPG, PNG, or WebP file.')
  }
  if (file.size > MAX_REPORT_BYTES) {
    throw new Error('Hospital report file must be smaller than 4 MB.')
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result)
      } else {
        reject(new Error('Could not read uploaded report file.'))
      }
    }
    reader.onerror = () => reject(new Error('Could not read uploaded report file.'))
    reader.readAsDataURL(file)
  })

  return {
    name: file.name.slice(0, 180),
    dataUrl,
    mime,
  }
}

export function isPdfReport(reportUrl?: string, reportName?: string, reportMime?: string): boolean {
  if ((reportMime || '').toLowerCase() === 'application/pdf') return true
  if ((reportUrl || '').startsWith('data:application/pdf')) return true
  if ((reportName || '').toLowerCase().endsWith('.pdf')) return true
  return false
}

export function dataUrlToBlobUrl(dataUrl: string): { url: string; revoke: () => void } {
  if (!dataUrl.startsWith('data:')) {
    return { url: dataUrl, revoke: () => {} }
  }
  const [header, b64] = dataUrl.split(',', 2)
  const mimeMatch = /^data:([^;]+)/i.exec(header || '')
  const mime = mimeMatch ? mimeMatch[1] : 'application/octet-stream'
  const binary = atob(b64 || '')
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i)
  }
  const blob = new Blob([bytes], { type: mime })
  const objectUrl = URL.createObjectURL(blob)
  return {
    url: objectUrl,
    revoke: () => URL.revokeObjectURL(objectUrl),
  }
}

export function openReportInNewTab(reportUrl: string): void {
  const { url, revoke } = dataUrlToBlobUrl(reportUrl)
  window.open(url, '_blank', 'noopener,noreferrer')
  if (url !== reportUrl) {
    window.setTimeout(revoke, 60_000)
  }
}

export function downloadReportFile(reportUrl: string, reportName?: string): void {
  const { url, revoke } = dataUrlToBlobUrl(reportUrl)
  const a = document.createElement('a')
  a.href = url
  a.download = reportName || 'hospital-report'
  document.body.appendChild(a)
  a.click()
  a.remove()
  if (url !== reportUrl) {
    window.setTimeout(revoke, 10_000)
  }
}

export function extractLegacyReportName(notes?: string): string {
  const match = /\[Hospital Report:\s*([^\]]+)\]/i.exec(notes || '')
  return match ? match[1].trim() : ''
}
