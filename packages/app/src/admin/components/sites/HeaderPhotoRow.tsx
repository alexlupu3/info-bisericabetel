import { useEffect, useRef, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api, type Site } from '../../api/client'
import { useToast } from '../../context/ToastContext'
import { BUTTON_DANGER } from '../ui/form'
import HeaderPhotoDialog from './HeaderPhotoDialog'
import { loadPhoto, type LoadedPhoto } from './crop-photo'

/** The site's header photo on its card: add, replace, remove (spec 17). It saves on its own. */
export default function HeaderPhotoRow({ site }: { site: Site }) {
  const qc = useQueryClient()
  const { toast } = useToast()
  const chooseRef = useRef<HTMLButtonElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const [photo, setPhoto] = useState<LoadedPhoto | null>(null)
  const [error, setError] = useState('')
  const mountedRef = useRef(false)
  const current = site.headerImage ?? null

  useEffect(() => () => photo?.release(), [photo])
  useEffect(() => {
    mountedRef.current = true
    return () => { mountedRef.current = false }
  }, [])

  const saved = (next: Site) => {
    qc.setQueryData<{ sites: Site[] }>(['sites'], old =>
      old && { ...old, sites: old.sites.map(s => (s.slug === next.slug ? next : s)) })
    qc.invalidateQueries({ queryKey: ['sites'] })
    qc.invalidateQueries({ queryKey: ['media'] })
  }

  const remove = useMutation({
    mutationFn: () => api.sites.removeHeaderImage(site.slug),
    onSuccess: next => { saved(next); toast('Fotografie eliminată'); chooseRef.current?.focus() },
    onError: () => setError('Fotografia nu a putut fi eliminată. Încearcă din nou.'),
  })

  const choose = async (file: File | undefined) => {
    if (!file) return
    setError('')
    try {
      const loaded = await loadPhoto(file)
      if (mountedRef.current) setPhoto(loaded)
      else loaded.release()
    } catch {
      setError('Fișierul nu poate fi citit ca imagine. Încearcă un JPEG, PNG sau WebP.')
    }
  }

  return (
    <div className="pl-6 mt-4" data-testid={`header-photo-${site.slug}`}>
      <span className="block mb-2 text-(--muted) text-xs tracking-widest uppercase font-content">Fotografie antet</span>
      {current && (
        <img
          src={current.variants[0]?.url ?? current.url}
          alt=""
          width={current.width}
          height={current.height}
          data-testid="header-photo-current"
          className="block w-full max-w-80 h-auto mb-2 bg-(--field)"
        />
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button
          ref={chooseRef}
          type="button"
          onClick={() => inputRef.current?.click()}
          aria-label={current ? `Înlocuiește fotografia pentru ${site.name}` : `Adaugă fotografie pentru ${site.name}`}
          className="px-3 min-h-10 theme-secondary text-xs tracking-widest uppercase font-content hover:bg-(--surface-3) transition-colors"
        >
          {current ? 'Înlocuiește' : 'Adaugă fotografie'}
        </button>
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          className="hidden"
          data-testid="header-photo-input"
          onChange={e => {
            const file = e.target.files?.[0]
            e.target.value = ''   // so the same file can be chosen again
            void choose(file)
          }}
        />
        {current && (
          <button
            type="button"
            className={BUTTON_DANGER}
            disabled={remove.isPending}
            aria-label={`Elimină fotografia pentru ${site.name}`}
            onClick={() => {
              if (!confirm(`Elimini fotografia de pe pagina „${site.name}”?`)) return
              setError('')
              remove.mutate()
            }}
          >
            {remove.isPending ? '…' : 'Elimină'}
          </button>
        )}
      </div>
      {error && <p role="alert" className="mt-2 text-sm font-content text-(--danger)">{error}</p>}
      {photo && (
        <HeaderPhotoDialog
          site={site}
          photo={photo}
          onClose={() => setPhoto(null)}
          onSaved={next => { saved(next); setPhoto(null); toast('Fotografie salvată') }}
          returnFocus={() => chooseRef.current}
        />
      )}
    </div>
  )
}
