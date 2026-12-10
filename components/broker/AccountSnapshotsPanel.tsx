'use client'

import type { BrokerAccountSnapshot, BrokerConnection } from '@/types'

interface Props {
  snapshots: BrokerAccountSnapshot[]
  connections: BrokerConnection[]
  onSync: (connection: BrokerConnection) => void
  syncing: boolean
}

export function AccountSnapshotsPanel({ snapshots, connections, onSync, syncing }: Props) {
  const demo = snapshots.filter(snapshot => snapshot.environment === 'demo')
  const live = snapshots.filter(snapshot => snapshot.environment === 'real')

  if (snapshots.length === 0) {
    return (
      <section className="workstation-panel p-4">
        <div className="workstation-label">Verified account snapshots</div>
        <p className="mt-2 text-xs text-muted">No synchronized broker balances yet. Connect a provider and run Synchronize — values appear only after a real adapter response.</p>
      </section>
    )
  }

  return (
    <section className="space-y-4">
      <Group title="Live accounts" rows={live} connections={connections} onSync={onSync} syncing={syncing} />
      <Group title="Demo / practice accounts" rows={demo} connections={connections} onSync={onSync} syncing={syncing} />
    </section>
  )
}

function Group({
  title,
  rows,
  connections,
  onSync,
  syncing,
}: {
  title: string
  rows: BrokerAccountSnapshot[]
  connections: BrokerConnection[]
  onSync: (connection: BrokerConnection) => void
  syncing: boolean
}) {
  if (rows.length === 0) return null
  return (
    <div className="workstation-panel p-4">
      <div className="workstation-label">{title}</div>
      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        {rows.map(snapshot => {
          const connection = connections.find(
            item => item.brokerId === snapshot.brokerId && item.accountId === snapshot.accountId && item.environment === snapshot.environment,
          )
          const staleMs = Date.now() - Date.parse(snapshot.retrievedAt)
          const stale = Number.isFinite(staleMs) && staleMs > 5 * 60 * 1000
          return (
            <div key={snapshot.id} className="rounded-lg border border-border bg-[#080C12] p-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold text-white">{connection?.nickname || `${snapshot.brokerId} ${snapshot.accountId}`}</div>
                  <div className="mt-1 font-mono text-[9px] uppercase text-muted">
                    {snapshot.brokerId} · {snapshot.environment} · {snapshot.source}
                  </div>
                </div>
                <span className={`rounded border px-2 py-0.5 font-mono text-[9px] ${stale ? 'border-[#E9A23B]/30 text-[#E9A23B]' : 'border-[#20C997]/30 text-[#20C997]'}`}>
                  {stale ? 'STALE' : 'FRESH'}
                </span>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 text-[11px]">
                <Metric label="Balance" value={`${snapshot.balance.toLocaleString()} ${snapshot.currency}`} />
                <Metric label="Equity" value={snapshot.equity != null ? `${snapshot.equity.toLocaleString()} ${snapshot.currency}` : '—'} />
                <Metric label="Free margin" value={snapshot.freeMargin != null ? String(snapshot.freeMargin) : '—'} />
                <Metric label="Used margin" value={snapshot.usedMargin != null ? String(snapshot.usedMargin) : '—'} />
                <Metric label="Floating P/L" value={snapshot.floatingPnl != null ? String(snapshot.floatingPnl) : '—'} />
                <Metric label="Positions" value={snapshot.positionsCount != null ? String(snapshot.positionsCount) : '—'} />
              </div>
              <div className="mt-2 font-mono text-[9px] text-muted">Synced {new Date(snapshot.retrievedAt).toLocaleString()}</div>
              {snapshot.incomplete && <div className="mt-1 text-[10px] text-[#E9A23B]">Incomplete sync — {snapshot.errors?.join(' ') || 'see diagnostics'}</div>}
              {connection && (
                <button
                  type="button"
                  disabled={syncing}
                  onClick={() => onSync(connection)}
                  className="mt-3 rounded-md border border-accent/30 px-2.5 py-1.5 text-[10px] font-mono text-accent disabled:opacity-50"
                >
                  Refresh
                </button>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="font-mono text-[9px] uppercase text-muted">{label}</div>
      <div className="mt-0.5 font-mono text-white">{value}</div>
    </div>
  )
}
