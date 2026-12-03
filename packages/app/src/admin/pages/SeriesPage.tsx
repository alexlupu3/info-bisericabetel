import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ExternalLink } from 'lucide-react'
import { api, type AdminSeries } from '../api/client'
import { useToast } from '../context/ToastContext'
import SeriesDialog from '../components/series/SeriesDialog'

type DialogState = { kind: 'create' } | { kind: 'edit'; id: string } | null

/** Romanian count phrase: "1 element", "3 elemente", "20 de elemente". */
function count(n: number, one: string, many: string): string {
  if (n === 1) return `1 ${one}`
  const rest = n % 100
  const de = n !== 0 && (rest === 0 || rest >= 20)
  return `${n} ${de ? 'de ' : ''}${many}`
}

/** Series list (spec 10, FR-116): every admin can create, edit, publish, view and delete. */
export default function SeriesPage() {
  const qc = useQueryClient()
  const { toast } = useToast()
  const { data, isLoading, error } = useQuery({ queryKey: ['admin-series'], queryFn: api.series.list })
  const [dialog, setDialog] = useState<DialogState>(null)
  const invalidate = () => qc.invalidateQueries({ queryKey: ['admin-series'] })
  const onError = (e: Error) => toast(e.message, 'error')

  const publishMut = useMutation({
    mutationFn: api.series.publish,
    onSuccess: () => { invalidate(); toast('Serie publicată') },
    onError,
  })
  const unpublishMut = useMutation({
    mutationFn: api.series.unpublish,
    onSuccess: () => { invalidate(); toast('Serie retrasă') },
    onError,
  })
  const deleteMut = useMutation({
    mutationFn: api.series.remove,
    onSuccess: () => {
      invalidate()
      // Content rows carry `seriesIds`; the deleted id is gone from them.
      qc.invalidateQueries({ queryKey: ['admin-content'] })
      toast('Serie ștearsă')
    },
    onError,
  })

  const series = data ?? []
  const editing = dialog?.kind === 'edit' ? series.find(s => s.id === dialog.id) : undefined

  const remove = (s: AdminSeries) => {
    if (confirm(`Seria va fi ștearsă. Cele ${s.assignmentCount} elemente asociate rămân neschimbate.`)) {
      deleteMut.mutate(s.id)
    }
  }

  return (
    <div className="p-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-bold">Serii</h1>
          <p className="text-xs font-content text-[var(--muted)] mt-1">
            Slujiri și întâlniri recurente, fiecare cu pagina ei publică.
          </p>
        </div>
        <button
          onClick={() => setDialog({ kind: 'create' })}
          data-testid="create-series-btn"
          className="self-start sm:self-auto px-4 py-2 theme-secondary text-xs tracking-widest uppercase font-content
                     hover:bg-[var(--surface-3)] hover:text-[var(--accent)] transition-colors">
          + Serie nouă
        </button>
      </div>

      {isLoading && <p className="text-[var(--muted)] font-content text-sm">Se încarcă…</p>}
      {error && <p role="alert" className="text-[var(--danger)] font-content text-sm">{(error as Error).message}</p>}

      {!isLoading && !error && series.length === 0 && (
        <p className="text-[var(--muted)] font-content text-sm" data-testid="series-empty">
          Nicio serie creată încă.
        </p>
      )}

      <ul className="flex flex-col gap-2" data-testid="series-list">
        {series.map(s => (
          <SeriesRow
            key={s.id}
            series={s}
            busy={publishMut.isPending || unpublishMut.isPending || deleteMut.isPending}
            onEdit={() => setDialog({ kind: 'edit', id: s.id })}
            onPublish={() => publishMut.mutate(s.id)}
            onUnpublish={() => unpublishMut.mutate(s.id)}
            onDelete={() => remove(s)}
          />
        ))}
      </ul>

      {series.length > 0 && (
        <p className="mt-6 text-xs font-content text-[var(--muted)]">
          Pentru a adăuga un element într-o serie, editează elementul și alege seria din câmpul „Serii".
        </p>
      )}

      {dialog?.kind === 'create' && (
        <SeriesDialog
          onClose={() => setDialog(null)}
          onSaved={() => { invalidate(); setDialog(null) }}
        />
      )}
      {dialog?.kind === 'edit' && editing && (
        <SeriesDialog
          key={editing.id}
          series={editing}
          onClose={() => setDialog(null)}
          onSaved={() => { invalidate(); setDialog(null) }}
        />
      )}
    </div>
  )
}

const ACTION = 'text-xs tracking-widest uppercase font-content transition-colors disabled:opacity-40'

function SeriesRow({ series: s, busy, onEdit, onPublish, onUnpublish, onDelete }: {
  series: AdminSeries
  busy: boolean
  onEdit: () => void
  onPublish: () => void
  onUnpublish: () => void
  onDelete: () => void
}) {
  const published = s.state === 'published'
  return (
    <li className="theme-card bg-[var(--surface)] px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-3"
        data-testid={`series-row-${s.id}`}>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-3 flex-wrap">
          <button onClick={onEdit} data-testid={`series-name-${s.id}`}
            className="text-sm font-content font-bold text-left truncate hover:text-[var(--accent)] transition-colors">
            {s.name}
          </button>
          <span data-testid={`series-state-${s.id}`}
            className={`text-[10px] font-content uppercase tracking-widest ${published ? 'text-[var(--success)]' : 'text-[var(--warning)]'}`}>
            {published ? 'Publicată' : 'Ciornă'}
          </span>
        </div>
        <p className="mt-0.5 text-xs font-content text-[var(--muted)] flex flex-wrap gap-x-3">
          <span className="font-mono" data-testid={`series-slug-${s.id}`}>/serie/{s.slug}</span>
          <span data-testid={`series-counts-${s.id}`}>
            {count(s.itemCount, 'element', 'elemente')} · {count(s.upcomingCount, 'eveniment urmează', 'evenimente urmează')}
          </span>
        </p>
      </div>
      <div className="flex items-center gap-4 flex-wrap flex-shrink-0">
        <button onClick={onEdit} data-testid={`series-edit-${s.id}`} className={`${ACTION} text-[var(--text)] hover:text-[var(--accent)]`}>
          Editează
        </button>
        {published ? (
          <button onClick={onUnpublish} disabled={busy} data-testid={`series-unpublish-${s.id}`}
            className={`${ACTION} text-[var(--warning)] hover:opacity-80`}>
            Retrage
          </button>
        ) : (
          <button onClick={onPublish} disabled={busy} data-testid={`series-publish-${s.id}`}
            className={`${ACTION} text-[var(--success)] hover:opacity-80`}>
            Publică
          </button>
        )}
        {published && (
          <a href={`/serie/${s.slug}`} target="_blank" rel="noopener noreferrer" data-testid={`series-view-${s.id}`}
            className={`${ACTION} inline-flex items-center gap-1 text-[var(--muted)] hover:text-[var(--text)]`}>
            Vezi pagina <ExternalLink size={12} aria-hidden="true" />
          </a>
        )}
        <button onClick={onDelete} disabled={busy} data-testid={`series-delete-${s.id}`}
          className={`${ACTION} text-[var(--muted)] hover:text-[var(--danger)]`}>
          Șterge
        </button>
      </div>
    </li>
  )
}
