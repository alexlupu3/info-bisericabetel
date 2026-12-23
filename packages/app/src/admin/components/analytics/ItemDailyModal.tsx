import { useQuery } from '@tanstack/react-query'
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  Legend,
} from 'recharts'
import { api } from '../../api/client'
import { formatDayLabel } from '../../../dates'
import Dialog, { DialogBody } from '../ui/Dialog'

interface Props {
  itemId: string
  itemTitle: string
  site?: string
  onClose: () => void
  /** Where the focus goes after closing. */
  returnFocus?: () => HTMLElement | null
}

interface TooltipPayloadEntry {
  dataKey: string
  name: string
  value: number
  color: string
}

/** Layer colours: theme tokens, in an order whose neighbours stay apart for colour-blind viewers too. */
const LINK_COLORS = [2, 3, 4, 5, 6, 7].map(n => `var(--chart-${n})`)
const linkColor = (i: number) => LINK_COLORS[i % LINK_COLORS.length]
/** Past the last colour they repeat, with a dashed line. */
const linkDash = (i: number) => (i >= LINK_COLORS.length ? '5 3' : undefined)

function CustomTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean
  payload?: TooltipPayloadEntry[]
  label?: string
}) {
  if (!active || !payload?.length) return null
  const total = payload.reduce((sum, e) => sum + (e.value ?? 0), 0)
  return (
    <div className="theme-overlay px-3 py-2 text-xs font-content">
      <p className="text-(--text) mb-1">{label}</p>
      {payload.map((entry) => (
        <p key={entry.dataKey} className="flex items-center gap-1.5 text-(--text)">
          <span aria-hidden="true" className="size-2 shrink-0" style={{ backgroundColor: entry.color }} />
          {entry.name}: {entry.value.toLocaleString('ro-RO')}
        </p>
      ))}
      {payload.length > 1 && (
        <p className="text-(--muted) mt-1 theme-divider pt-1">
          Total: {total.toLocaleString('ro-RO')}
        </p>
      )}
    </div>
  )
}

export default function ItemDailyModal({ itemId, itemTitle, site, onClose, returnFocus }: Props) {
  const { data, isLoading, isError } = useQuery({
    queryKey: ['admin-analytics-item-daily', itemId, site],
    queryFn: () => api.analytics.itemDaily(itemId, site),
  })

  return (
    <Dialog
      testId="item-daily-modal"
      closeTestId="item-daily-close"
      title="Clickuri"
      description={itemTitle}
      layout="wide"
      kind="report"
      onRequestClose={onClose}
      returnFocus={returnFocus}
    >
      <DialogBody>
        {isLoading && (
          <p className="text-(--muted) font-content text-sm">Se încarcă…</p>
        )}
        {isError && (
          <p className="text-(--danger) font-content text-sm">Eroare la încărcare.</p>
        )}

        {data && (
          <>
            <ResponsiveContainer width="100%" height={260}>
              <AreaChart data={data.daily} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="grad-website" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--chart-1)" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="var(--chart-1)" stopOpacity={0.05} />
                  </linearGradient>
                  {data.shortLinks.map((sl, i) => (
                    <linearGradient key={sl.id} id={`grad-${sl.id}`} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={linkColor(i)} stopOpacity={0.4} />
                      <stop offset="95%" stopColor={linkColor(i)} stopOpacity={0.05} />
                    </linearGradient>
                  ))}
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--surface-2)" />
                <XAxis
                  dataKey="date"
                  stroke="var(--muted)"
                  tick={{ fontSize: 11, fill: 'var(--muted)' }}
                  tickFormatter={formatDayLabel}
                />
                <YAxis
                  stroke="var(--muted)"
                  tick={{ fontSize: 11, fill: 'var(--muted)' }}
                  allowDecimals={false}
                />
                <Tooltip content={<CustomTooltip />} />
                {data.shortLinks.length > 0 && (
                  <Legend
                    itemSorter={null} // the stacking order, from the bottom up
                    wrapperStyle={{ fontSize: 11, fontFamily: 'inherit' }}
                    formatter={(value) => (
                      <span style={{ color: 'var(--muted)', fontSize: 11 }}>{value}</span>
                    )}
                  />
                )}
                {/* Website layer — always bottom */}
                <Area
                  type="monotone"
                  dataKey="website"
                  stackId="clicks"
                  stroke="var(--chart-1)"
                  fill="url(#grad-website)"
                  strokeWidth={2}
                  name="Website"
                  dot={false}
                />
                {/* One layer per short link, stacked on top */}
                {data.shortLinks.map((sl, i) => (
                  <Area
                    key={sl.id}
                    type="monotone"
                    dataKey={sl.id}
                    stackId="clicks"
                    stroke={linkColor(i)}
                    fill={`url(#grad-${sl.id})`}
                    strokeWidth={2}
                    strokeDasharray={linkDash(i)}
                    name={sl.label}
                    dot={false}
                  />
                ))}
              </AreaChart>
            </ResponsiveContainer>

            {data.shortLinks.length === 0 && (
              <p className="text-xs font-content text-(--muted) mt-2 text-center">
                Nu există link-uri scurte pentru acest element.
              </p>
            )}
          </>
        )}
      </DialogBody>
    </Dialog>
  )
}
