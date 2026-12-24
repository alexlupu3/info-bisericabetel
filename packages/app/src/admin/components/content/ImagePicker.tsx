import { useState, type HTMLAttributes } from 'react'
import MediaLibraryModal from './MediaLibraryModal'
import { authFetch } from '../../api/client'
import { FIELD_HINT, FieldLabel } from '../ui/form'

// ── Image picker ────────────────────────────────────────────────────────────────

export default function ImagePicker({ label, note, value, onChange, testId, hint, wholePreview }: {
  label: string
  /** Quiet text after the label, e.g. "(opțional)". */
  note?: string
  value: string
  onChange: (url: string) => void
  testId?: string
  hint?: string
  /** Shows the whole image, uncropped, on an element with these attributes (a series cover, FR-139). */
  wholePreview?: HTMLAttributes<HTMLDivElement>
}) {
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState('')
  const [dragging, setDragging] = useState(false)
  const [showLibrary, setShowLibrary] = useState(false)

  const handleUpload = async (file: File) => {
    setUploading(true); setUploadError('')
    if (file.size > 5 * 1024 * 1024) {
      setUploadError('Imaginea depășește limita de 5 MB.')
      setUploading(false)
      return
    }
    try {
      const fd = new FormData()
      fd.append('file', file)
      const res = await authFetch('/api/admin/media', { method: 'POST', body: fd })
      if (!res.ok) {
        let msg = `Eroare la upload (${res.status})`
        try { const j = await res.json(); msg = j.error ?? msg } catch {}
        throw new Error(msg)
      }
      const json = await res.json()
      onChange(json.url)
    } catch (e: any) { setUploadError(e.message) } finally { setUploading(false) }
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault(); setDragging(false)
    const file = e.dataTransfer.files?.[0]
    if (file) handleUpload(file)
  }

  return (
    <div>
      <FieldLabel note={note}>{label}</FieldLabel>

      {value ? (
        <div className="space-y-2">
          {wholePreview ? (
            <div {...wholePreview} className="w-fit max-w-full bg-(--bg)">
              <img src={value} alt="" data-testid={testId} className="block max-h-48 max-w-full" />
            </div>
          ) : (
            <img src={value} alt="" data-testid={testId} className="max-h-32 object-cover opacity-80" />
          )}
          <div className="flex gap-2">
            <label className="inline-flex items-center px-3 min-h-10 theme-secondary text-xs tracking-widest uppercase font-content cursor-pointer hover:bg-(--surface-3) transition-colors"
                   data-testid="upload-btn">
              {uploading ? '…' : 'Înlocuiește'}
              <input type="file" accept="image/*" className="hidden"
                onChange={e => { const f = e.target.files?.[0]; if (f) handleUpload(f) }} />
            </label>
            <button type="button" onClick={() => setShowLibrary(true)}
              className="px-3 min-h-10 theme-secondary text-xs tracking-widest uppercase font-content hover:bg-(--surface-3) transition-colors">
              Librărie
            </button>
            <button type="button" onClick={() => onChange('')}
              className="px-3 min-h-10 text-xs tracking-widest uppercase font-content text-(--muted) hover:text-(--text) transition-colors">
              Șterge
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <label
            className={`flex flex-col items-center justify-center gap-1 h-28 cursor-pointer transition-colors ${
              dragging ? 'theme-selected' : 'theme-secondary hover:bg-(--surface-3)'
            }`}
            onDragOver={e => { e.preventDefault(); setDragging(true) }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
            data-testid="upload-btn"
          >
            {uploading
              ? <span className="text-sm font-content text-(--muted)">Se încarcă…</span>
              : <>
                  <span className="text-sm font-content text-(--muted)">Trage imaginea aici</span>
                  <span className="text-xs font-content text-(--muted)">sau click pentru upload</span>
                </>
            }
            <input type="file" accept="image/*" className="hidden"
              onChange={e => { const f = e.target.files?.[0]; if (f) handleUpload(f) }} />
          </label>
          <button type="button" onClick={() => setShowLibrary(true)}
            className="w-full px-3 min-h-10 theme-secondary text-xs tracking-widest uppercase font-content hover:bg-(--surface-3) transition-colors">
            Alege din librărie
          </button>
        </div>
      )}

      {hint && <p className={FIELD_HINT}>{hint}</p>}
      {uploadError && <p className="text-(--danger) text-xs font-content mt-1">{uploadError}</p>}
      {showLibrary && (
        <MediaLibraryModal
          onSelect={url => { onChange(url); setShowLibrary(false) }}
          onClose={() => setShowLibrary(false)}
        />
      )}
    </div>
  )
}

