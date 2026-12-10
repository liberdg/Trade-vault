'use client'

import { useEffect, useState } from 'react'
import { AlertTriangle, CheckCircle2, Link2, RefreshCw, Search, ShieldCheck, Stethoscope, Trash2, Unlink } from 'lucide-react'
import { BROKER_CATALOG, BrokerCatalogEntry } from '@/lib/broker/core'
import { integrationLabel, mapConnectionStatus, mapTestResultToUiStatus, providerKind } from '@/lib/broker/status'
import { db, getSettings, updateSettings, upsertAccountSnapshot, listAccountSnapshots, logBrokerEvent, listRecentBrokerEvents } from '@/lib/db'
import type { BrokerAccountSnapshot, BrokerConnection, BrokerConnectionEvent, BrokerConnectionStatus, BrokerConnectionType } from '@/types'
import { v4 as uuidv4 } from 'uuid'
import { DerivAccountPanel } from './DerivAccountPanel'
import { BrokerOrderForm } from './BrokerOrderForm'
import { AccountSnapshotsPanel } from './AccountSnapshotsPanel'
import { StoredConnectionsPanel } from './StoredConnectionsPanel'
import { getExecutionSecretHeaders, readExecutionSecretSession, setExecutionSecretSession } from '@/lib/broker/client-execution-headers'

const DERIV_SESSION_APP_ID_KEY = 'smrt-deriv-app-id-session'
const DERIV_SESSION_TOKEN_KEY = 'smrt-deriv-token-session'

function readDerivSession(): { appId: string; token: string } {
  if (typeof window === 'undefined') return { appId: '', token: '' }
  try {
    return {
      appId: window.sessionStorage.getItem(DERIV_SESSION_APP_ID_KEY) ?? '',
      token: window.sessionStorage.getItem(DERIV_SESSION_TOKEN_KEY) ?? '',
    }
  } catch {
    return { appId: '', token: '' }
  }
}

function writeDerivSession(appId: string, token: string) {
  if (typeof window === 'undefined') return
  try {
    if (appId) window.sessionStorage.setItem(DERIV_SESSION_APP_ID_KEY, appId)
    else window.sessionStorage.removeItem(DERIV_SESSION_APP_ID_KEY)
    if (token) window.sessionStorage.setItem(DERIV_SESSION_TOKEN_KEY, token)
    else window.sessionStorage.removeItem(DERIV_SESSION_TOKEN_KEY)
  } catch {
    // sessionStorage unavailable — keep credentials in React state only
  }
}

export function BrokerCenter() {
  const [catalog, setCatalog] = useState<BrokerCatalogEntry[]>(BROKER_CATALOG)
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<BrokerCatalogEntry>(BROKER_CATALOG[0])
  const [connectionType, setConnectionType] = useState<BrokerConnectionType>(BROKER_CATALOG[0].connectionTypes[0])
  const [environment, setEnvironment] = useState<'demo' | 'real'>('demo')
  const [nickname, setNickname] = useState('')
  const [derivAppId, setDerivAppId] = useState('')
  const [derivToken, setDerivToken] = useState('')
  const [derivAccounts, setDerivAccounts] = useState<Array<{ accountId: string; environment: 'demo' | 'real'; currency?: string; accountType?: string }>>([])
  const [selectedDerivAccountId, setSelectedDerivAccountId] = useState('')
  const [testing, setTesting] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [testResult, setTestResult] = useState<{ status: string; message: string; accountId?: string } | null>(null)
  const [connections, setConnections] = useState<BrokerConnection[]>([])
  const [activeAccount, setActiveAccount] = useState<{ brokerId: string; accountId: string; environment: 'demo' | 'real' } | null>(null)
  const [closeReport, setCloseReport] = useState('')
  const [syncReport, setSyncReport] = useState('')
  const [oandaStatus, setOandaStatus] = useState<{
    connected: boolean
    configured: boolean
    environment: 'practice' | 'live'
    liveExecutionEnabled: boolean
    message?: string
    accountId?: string
    balance?: number | null
    currency?: string
  } | null>(null)
  const [executionSecret, setExecutionSecret] = useState('')
  const [snapshots, setSnapshots] = useState<BrokerAccountSnapshot[]>([])
  const [events, setEvents] = useState<BrokerConnectionEvent[]>([])
  const [diagnoseReport, setDiagnoseReport] = useState('')
  const [diagnosing, setDiagnosing] = useState(false)
  const [renameDraft, setRenameDraft] = useState<Record<string, string>>({})

  const refreshLocalData = async () => {
    setConnections(await db.brokerConnections.toArray())
    setSnapshots(await listAccountSnapshots())
    setEvents(await listRecentBrokerEvents(12))
  }

  const refreshOandaStatus = async () => {
    try {
      const response = await fetch('/api/broker/oanda/status', {
        cache: 'no-store',
        headers: { ...getExecutionSecretHeaders() },
      })
      const json = await response.json()
      if (!response.ok) {
        setOandaStatus({
          connected: false,
          configured: false,
          environment: 'practice',
          liveExecutionEnabled: false,
          message: json.error || json.message || 'OANDA status unavailable',
        })
        return
      }
      setOandaStatus({
        connected: !!json.connected,
        configured: !!json.configured,
        environment: json.environment === 'live' ? 'live' : 'practice',
        liveExecutionEnabled: !!json.liveExecutionEnabled,
        message: json.message,
        accountId: json.accountId,
        balance: json.balance,
        currency: json.currency,
      })
    } catch {
      setOandaStatus({
        connected: false,
        configured: false,
        environment: 'practice',
        liveExecutionEnabled: false,
        message: 'Could not reach OANDA status endpoint.',
      })
    }
  }

  useEffect(() => {
    void refreshLocalData()
    const session = readDerivSession()
    setExecutionSecret(readExecutionSecretSession())
    getSettings().then(settings => {
      setDerivAppId(session.appId || settings.derivAppId || '')
      setDerivToken(session.token)
      const active = settings.activeBrokerAccount ?? null
      setActiveAccount(active)
      if (active) {
        const entry = BROKER_CATALOG.find(item => item.id === active.brokerId)
        if (entry) { setSelected(entry); setConnectionType(entry.connectionTypes[0]); setEnvironment(active.environment) }
      }
    })
    void refreshOandaStatus()
  }, [])

  const canTestConnect = selected.integrationStatus === 'real_adapter' || selected.integrationStatus === 'bridge_required'

  const filtered = catalog.filter(entry => {
    const haystack = `${entry.name} ${entry.description} ${entry.platform} ${providerKind(entry)} ${integrationLabel(entry.integrationStatus)}`.toLowerCase()
    return haystack.includes(query.toLowerCase())
  })

  const connectedForSelected = connections.filter(connection => connection.brokerId === selected.id)
  const selectedUiStatus = mapConnectionStatus(
    connectedForSelected.find(connection => connection.status === 'connected')?.status,
    selected,
    selected.id === 'oanda' ? !!oandaStatus?.configured : selected.integrationStatus !== 'bridge_required',
  )

  const selectBroker = (entry: BrokerCatalogEntry) => {
    setSelected(entry)
    setConnectionType(entry.connectionTypes[0])
    setTestResult(null)
    setNickname('')
    if (entry.id !== 'deriv') { setDerivAccounts([]); setSelectedDerivAccountId('') }
  }

  const testConnection = async () => {
    if (!canTestConnect) {
      setTestResult({ status: 'disconnected', message: 'This broker has no verified adapter yet. Connection testing is disabled until an authenticated integration is implemented.' })
      return
    }
    if (selected.id === 'deriv' && (!derivAppId.trim() || !derivToken.trim())) {
      setTestResult({ status: 'invalid_request', message: 'Enter your Deriv App ID and Personal Access Token to test this connection.' })
      return
    }
    setTesting(true)
    setTestResult(null)
    try {
      const response = await fetch('/api/broker/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ brokerId: selected.id, connectionType, environment, ...(selected.id === 'deriv' ? { appId: derivAppId.trim(), token: derivToken.trim(), ...(selectedDerivAccountId ? { accountId: selectedDerivAccountId } : {}) } : {}) }),
      })
      const result = await response.json()
      if (!response.ok) {
        setTestResult({ status: result.status || 'connection_error', message: result.message || 'Broker request rejected.' })
        await logBrokerEvent({ brokerId: selected.id, operation: 'connect', result: 'failure', message: result.message || 'Broker request rejected.', errorCode: result.status })
        await refreshLocalData()
        return
      }
      if (result.status === 'connected' && !result.accountId) {
        setTestResult({ status: 'synchronization_error', message: 'Broker validation did not return a verified account ID. Connection was not saved.' })
        await logBrokerEvent({ brokerId: selected.id, operation: 'connect', result: 'failure', message: 'Missing account ID after connect.', errorCode: 'synchronization_error' })
        await refreshLocalData()
        return
      }
      setTestResult(result)
      if (selected.id === 'deriv' && Array.isArray(result.accounts)) {
        const discovered = result.accounts.filter((account: unknown) => account && typeof account === 'object' && 'accountId' in account && 'environment' in account) as typeof derivAccounts
        setDerivAccounts(discovered)
        if (!selectedDerivAccountId && result.accountId) setSelectedDerivAccountId(String(result.accountId))
        // Persist discovered account identities as unverified/disconnected. Only the
        // account whose OTP WebSocket was successfully checked below becomes connected.
        const knownConnections = await db.brokerConnections.toArray()
        for (const discoveredAccount of discovered) {
          const known = knownConnections.find(connection => connection.brokerId === 'deriv' && connection.accountId === discoveredAccount.accountId && connection.environment === discoveredAccount.environment)
          if (!known) {
            await db.brokerConnections.put({
              id: uuidv4(),
              brokerId: 'deriv',
              brokerName: 'Deriv',
              connectionType: 'official_api',
              accountId: discoveredAccount.accountId,
              nickname: `Deriv ${discoveredAccount.accountId}`,
              environment: discoveredAccount.environment,
              permissionMode: 'read_only',
              status: 'disconnected',
              platform: 'deriv_api',
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            })
          }
        }
      }
      if (result.status === 'connected') {
        const existing = connections.find(connection =>
          connection.brokerId === selected.id &&
          connection.connectionType === connectionType &&
          connection.accountId === result.accountId
        )
        const connection: BrokerConnection = {
          id: existing?.id ?? uuidv4(),
          brokerId: selected.id,
          brokerName: selected.name,
          connectionType,
          accountId: result.accountId,
          nickname: nickname.trim() || (selected.id === 'deriv' ? `Deriv ${result.accountId}` : existing?.nickname),
          environment,
          permissionMode: selected.recommendedPermission,
          status: 'connected',
          server: result.server,
          platform: selected.platform,
          lastSync: result.checkedAt ?? new Date().toISOString(),
          createdAt: existing?.createdAt ?? new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        }
        await db.brokerConnections.put(connection)
        const nextActive = { brokerId: connection.brokerId, accountId: connection.accountId!, environment: connection.environment }
        // Persist App ID only. Tokens stay in sessionStorage / React state — never IndexedDB.
        if (selected.id === 'deriv') writeDerivSession(derivAppId.trim(), derivToken.trim())
        await updateSettings({
          activeBrokerAccount: nextActive,
          ...(selected.id === 'deriv' ? { derivAppId: derivAppId.trim(), derivToken: undefined } : {}),
        })
        setActiveAccount(nextActive)
        await logBrokerEvent({
          brokerId: connection.brokerId,
          accountId: connection.accountId,
          operation: 'connect',
          result: 'success',
          message: result.message || 'Connection verified and saved.',
        })
        await refreshLocalData()
      } else {
        await logBrokerEvent({
          brokerId: selected.id,
          accountId: typeof result.accountId === 'string' ? result.accountId : undefined,
          operation: 'connect',
          result: 'failure',
          message: result.message || 'Connection not established.',
          errorCode: result.status,
        })
        await refreshLocalData()
      }
    } catch (error) {
      setTestResult({ status: 'connection_error', message: error instanceof Error ? error.message : 'Connection test failed.' })
    } finally {
      setTesting(false)
    }
  }

  const diagnoseConnection = async () => {
    setDiagnosing(true)
    setDiagnoseReport('')
    try {
      const response = await fetch('/api/broker/diagnose', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ brokerId: selected.id }),
      })
      const result = await response.json()
      const lines = [
        `${result.status} · ${result.name} · ${result.providerKind}`,
        `Integration: ${result.integrationLabel}`,
        `Server configured: ${result.serverConfigured ? 'yes' : 'no'}`,
        ...(Array.isArray(result.checks) ? result.checks.map((check: { name: string; ok: boolean; detail: string }) => `${check.ok ? 'OK' : 'FAIL'} ${check.name}: ${check.detail}`) : []),
        result.correlationId ? `Correlation: ${result.correlationId}` : '',
      ].filter(Boolean)
      setDiagnoseReport(lines.join('\n'))
      await logBrokerEvent({
        brokerId: selected.id,
        accountId: typeof result.accountId === 'string' ? result.accountId : undefined,
        operation: 'diagnose',
        result: response.ok && result.status === 'CONNECTED' ? 'success' : 'failure',
        message: lines[0],
        correlationId: result.correlationId,
        errorCode: result.status,
      })
      await refreshLocalData()
    } catch (error) {
      setDiagnoseReport(error instanceof Error ? error.message : 'Diagnose failed.')
    } finally {
      setDiagnosing(false)
    }
  }

  const renameConnection = async (connection: BrokerConnection) => {
    const nextName = (renameDraft[connection.id] ?? connection.nickname ?? '').trim()
    if (!nextName) return
    await db.brokerConnections.put({ ...connection, nickname: nextName, updatedAt: new Date().toISOString() })
    await refreshLocalData()
  }

  const activateAccount = async (connection: BrokerConnection) => {
    if (!connection.accountId || connection.status !== 'connected') return
    const active = { brokerId: connection.brokerId, accountId: connection.accountId, environment: connection.environment }
    await updateSettings({ activeBrokerAccount: active })
    setActiveAccount(active)
  }

  const updateConnectionStatus = async (connection: BrokerConnection, status: BrokerConnectionStatus) => {
    const updated = { ...connection, status, updatedAt: new Date().toISOString(), lastSync: status === 'disconnected' ? connection.lastSync : new Date().toISOString() }
    await db.brokerConnections.put(updated)
    if (status === 'disconnected' && activeAccount?.brokerId === connection.brokerId && activeAccount.accountId === connection.accountId && activeAccount.environment === connection.environment) { await updateSettings({ activeBrokerAccount: undefined }); setActiveAccount(null) }
    if (status === 'disconnected') {
      await logBrokerEvent({ brokerId: connection.brokerId, accountId: connection.accountId, operation: 'disconnect', result: 'success', message: 'Connection marked disconnected in SMRT (broker account unchanged).' })
    }
    await refreshLocalData()
  }

  const removeConnection = async (connection: BrokerConnection) => {
    if (!confirm(`Remove ${connection.nickname || connection.accountId || connection.brokerName} from SMRT? This does not close or delete the broker account.`)) return
    await db.brokerConnections.delete(connection.id)
    if (activeAccount?.brokerId === connection.brokerId && activeAccount.accountId === connection.accountId && activeAccount.environment === connection.environment) { await updateSettings({ activeBrokerAccount: undefined }); setActiveAccount(null) }
    await logBrokerEvent({ brokerId: connection.brokerId, accountId: connection.accountId, operation: 'disconnect', result: 'success', message: 'Association removed from SMRT only.' })
    await refreshLocalData()
  }

  const synchronizeConnection = async (connection: BrokerConnection) => {
    if (!connection.accountId) return
    setSyncing(true)
    setSyncReport('')
    try {
      if (connection.brokerId === 'deriv') {
        if (!derivAppId.trim() || !derivToken.trim()) {
          setSyncReport('Deriv sync requires App ID and Personal Access Token for this browser session.')
          return
        }
        const response = await fetch('/api/broker/deriv/account-data', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            appId: derivAppId.trim(),
            token: derivToken.trim(),
            accountId: connection.accountId,
            environment: connection.environment,
          }),
        })
        const result = await response.json()
        if (!response.ok) {
          const failed = { ...connection, status: 'synchronization_error' as const, lastSyncStatus: 'failed' as const, lastSyncError: result.error || 'Deriv sync failed', updatedAt: new Date().toISOString() }
          await db.brokerConnections.put(failed)
          await refreshLocalData()
          setSyncReport(result.error || 'Deriv synchronization failed.')
          await logBrokerEvent({ brokerId: connection.brokerId, accountId: connection.accountId, operation: 'synchronize', result: 'failure', message: result.error || 'Deriv sync failed.', errorCode: 'synchronization_error' })
          await refreshLocalData()
          return
        }
        await upsertAccountSnapshot({
          id: `${connection.brokerId}:${connection.accountId}:${connection.environment}`,
          brokerId: connection.brokerId,
          accountId: connection.accountId,
          environment: connection.environment,
          currency: String(result.currency),
          balance: Number(result.balance),
          positionsCount: typeof result.positionsCount === 'number' ? result.positionsCount : undefined,
          source: 'deriv.otp.websocket',
          retrievedAt: result.retrievedAt || new Date().toISOString(),
          incomplete: false,
        })
        const refreshed = {
          ...connection,
          status: 'connected' as const,
          lastSync: result.retrievedAt || new Date().toISOString(),
          lastSyncStatus: 'synchronized' as const,
          lastSyncError: undefined,
          updatedAt: new Date().toISOString(),
        }
        await db.brokerConnections.put(refreshed)
        setSyncReport(`Deriv synchronized · balance ${result.balance} ${result.currency} · positions ${result.positionsCount ?? 0}`)
        await logBrokerEvent({ brokerId: connection.brokerId, accountId: connection.accountId, operation: 'synchronize', result: 'success', message: `Deriv synchronized · ${result.balance} ${result.currency}` })
        await refreshLocalData()
        return
      }

      const response = await fetch('/api/broker/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          brokerId: connection.brokerId,
          accountId: connection.accountId,
          environment: connection.environment,
        }),
      })
      const result = await response.json()
      if (result.status === 'failed' || !result.balance) {
        const failed = {
          ...connection,
          status: 'synchronization_error' as const,
          lastSyncStatus: 'failed' as const,
          lastSyncError: Array.isArray(result.errors) ? result.errors.join(' ') : 'Synchronization failed',
          updatedAt: new Date().toISOString(),
        }
        await db.brokerConnections.put(failed)
        await refreshLocalData()
        setSyncReport(failed.lastSyncError || 'Synchronization failed.')
        await logBrokerEvent({ brokerId: connection.brokerId, accountId: connection.accountId, operation: 'synchronize', result: 'failure', message: failed.lastSyncError || 'Synchronization failed.', errorCode: 'failed' })
        await refreshLocalData()
        return
      }
      await upsertAccountSnapshot({
        id: `${connection.brokerId}:${connection.accountId}:${connection.environment}`,
        brokerId: connection.brokerId,
        accountId: connection.accountId,
        environment: connection.environment,
        currency: result.balance.currency,
        balance: result.balance.balance,
        equity: result.balance.equity,
        floatingPnl: result.balance.floatingPnl,
        usedMargin: result.balance.usedMargin,
        freeMargin: result.balance.freeMargin,
        positionsCount: Array.isArray(result.positions) ? result.positions.length : undefined,
        pendingOrdersCount: Array.isArray(result.orders) ? result.orders.length : undefined,
        source: result.balance.source,
        retrievedAt: result.synchronizedAt,
        incomplete: !!result.incomplete,
        errors: result.errors,
      })
      const refreshed = {
        ...connection,
        status: 'connected' as const,
        lastSync: result.synchronizedAt,
        lastSyncStatus: result.status as 'synchronized' | 'partial',
        lastSyncError: result.errors?.length ? result.errors.join(' ') : undefined,
        updatedAt: new Date().toISOString(),
      }
      await db.brokerConnections.put(refreshed)
      setSyncReport(`${String(result.status).toUpperCase()} · balance ${result.balance.balance} ${result.balance.currency}${result.balance.equity != null ? ` · equity ${result.balance.equity}` : ''}`)
      await logBrokerEvent({
        brokerId: connection.brokerId,
        accountId: connection.accountId,
        operation: 'synchronize',
        result: result.status === 'partial' ? 'partial' : 'success',
        message: `Sync ${result.status} · ${result.balance.balance} ${result.balance.currency}`,
      })
      await refreshLocalData()
    } catch (error) {
      setSyncReport(error instanceof Error ? error.message : 'Synchronization failed.')
    } finally {
      setSyncing(false)
    }
  }

  const reconnectConnection = async (connection: BrokerConnection) => {
    if (connection.brokerId === 'deriv') {
      const deriv = BROKER_CATALOG.find(entry => entry.id === 'deriv')
      if (deriv) selectBroker(deriv)
      setTestResult({
        status: 'credentials_required',
        message: derivAppId.trim() && derivToken.trim()
          ? 'Session Deriv credentials are available. Use Test & connect to verify this account.'
          : 'Deriv credentials are missing for this browser session. Enter App ID and Personal Access Token, then use Test & connect.',
      })
      return
    }
    setTesting(true)
    setTestResult(null)
    try {
      const response = await fetch('/api/broker/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ brokerId: connection.brokerId, connectionType: connection.connectionType }),
      })
      const result = await response.json()
      if (!response.ok) {
        setTestResult({ status: result.status || 'connection_error', message: result.message || 'Broker request rejected.' })
        return
      }
      if (result.status === 'connected' && connection.accountId && result.accountId && String(result.accountId) !== connection.accountId) {
        setTestResult({ status: 'account_mismatch', message: 'The broker validated a different account. This saved connection was not reconnected to prevent account switching.' })
        await updateConnectionStatus(connection, 'disconnected')
        return
      }
      setTestResult(result)
      if (result.status === 'connected') {
        const refreshed = { ...connection, status: 'connected' as const, accountId: result.accountId || connection.accountId, server: result.server || connection.server, lastSync: result.checkedAt || new Date().toISOString(), updatedAt: new Date().toISOString() }
        await db.brokerConnections.put(refreshed)
        await refreshLocalData()
      }
    } catch (error) {
      setTestResult({ status: 'connection_error', message: error instanceof Error ? error.message : 'Reconnect failed.' })
    } finally {
      setTesting(false)
    }
  }

  const closeAllPositions = async () => {
    setCloseReport('')
    if (!activeAccount) {
      setCloseReport('Select an active broker account before close-all.')
      return
    }
    if (!confirm(`Close ALL open positions on ${activeAccount.brokerId.toUpperCase()} account ${activeAccount.accountId} (${activeAccount.environment})?`)) return
    try {
      const response = await fetch('/api/broker/close-all', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getExecutionSecretHeaders() },
        body: JSON.stringify({
          confirm: true,
          brokerId: activeAccount.brokerId,
          accountId: activeAccount.accountId,
          accountIds: [activeAccount.accountId],
        }),
      })
      const result = await response.json()
      setCloseReport(`${String(result.status || 'error').toUpperCase()} — ${result.message}`)
    } catch (error) {
      setCloseReport(error instanceof Error ? error.message : 'Close-all request failed.')
    }
  }

  const connectedCount = connections.filter(connection => connection.status === 'connected').length
  const tradingCount = connections.filter(connection => connection.permissionMode === 'trading_enabled').length

  return (
    <div className="mx-auto max-w-[1500px] space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="workstation-label">Broker connectivity</div>
          <h1 className="mt-1 text-xl font-semibold tracking-tight text-white sm:text-2xl">Connection center</h1>
          <p className="mt-1 text-xs text-muted">Independent accounts, verified capabilities and explicit execution permissions</p>
        </div>
      </div>

      <StoredConnectionsPanel />

      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border lg:grid-cols-4">
        <SummaryMetric label="Configured accounts" value={String(connections.length)} />
        <SummaryMetric label="Online" value={String(connectedCount)} />
        <SummaryMetric label="Read-only" value={String(connections.filter(connection => connection.permissionMode === 'read_only').length)} />
        <SummaryMetric label="Trading enabled" value={String(tradingCount)} />
      </div>

      <div className="grid gap-4 xl:grid-cols-[280px_1fr_360px]">
        <aside className="workstation-panel p-2">
          <div className="relative mb-2">
            <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
            <input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search broker"
              className="w-full rounded-md border border-border bg-[#080C12] py-2 pl-9 pr-3 text-xs text-white placeholder:text-muted focus:border-accent/40 focus:outline-none" />
          </div>

          <div className="space-y-1">
            {filtered.map(entry => {
              const linked = connections.filter(connection => connection.brokerId === entry.id)
              const online = linked.some(connection => connection.status === 'connected')
              return (
                <button key={entry.id} onClick={() => selectBroker(entry)}
                  className={`w-full rounded-md border px-3 py-3 text-left ${selected.id === entry.id ? 'border-accent/30 bg-brand-soft' : 'border-transparent hover:border-border hover:bg-white/[0.025]'}`}>
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-semibold text-white">{entry.name}</div>
                    <span className="font-mono text-[8px] uppercase text-muted">{providerKind(entry)}</span>
                  </div>
                  <div className="mt-1 text-[9px] font-mono uppercase text-muted">{integrationLabel(entry.integrationStatus)}</div>
                  <div className="mt-1 text-[9px] font-mono text-muted">{linked.length} account(s) · {online ? 'online' : 'offline'}</div>
                </button>
              )
            })}
          </div>
        </aside>

        <section className="workstation-panel p-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="workstation-label">Selected provider · {providerKind(selected)}</div>
              <h2 className="mt-2 text-lg font-semibold text-white">{selected.name}</h2>
              <p className="mt-1 text-xs leading-relaxed text-muted">{selected.description}</p>
              <div className="mt-2 font-mono text-[9px] uppercase text-accent">Lifecycle · {selectedUiStatus.replaceAll('_', ' ')}</div>
              {testResult && <div className="mt-1 font-mono text-[9px] text-muted">Last test · {mapTestResultToUiStatus(testResult.status).replaceAll('_', ' ')}</div>}
            </div>
            <div className={`rounded-md border px-2 py-1 text-[9px] font-mono uppercase ${selected.integrationStatus === 'real_adapter' ? 'border-[#20C997]/20 text-[#20C997]' : 'border-gold/20 text-gold'}`}>
              {integrationLabel(selected.integrationStatus)}
            </div>
          </div>

          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <Field label="Connection method">
              <select value={connectionType} onChange={event => setConnectionType(event.target.value as BrokerConnectionType)} className="market-input">
                {selected.connectionTypes.map(type => <option key={type} value={type}>{type.replaceAll('_', ' ').toUpperCase()}</option>)}
              </select>
            </Field>
            <Field label="Account environment">
              <select value={environment} onChange={event => setEnvironment(event.target.value as 'demo' | 'real')} className="market-input">
                <option value="demo">DEMO / PRACTICE</option>
                <option value="real">REAL</option>
              </select>
            </Field>
            <Field label="Account nickname">
              <input value={nickname} onChange={event => setNickname(event.target.value)} placeholder="e.g. Main account" className="market-input" />
            </Field>
          </div>

          {selected.id === 'deriv' && derivAccounts.length > 0 && (
            <div className="mt-4 rounded-lg border border-border bg-[#080C12] p-3">
              <Field label={`Authorized Deriv accounts (${derivAccounts.length})`}>
                <select value={selectedDerivAccountId} onChange={event => { setSelectedDerivAccountId(event.target.value); const account = derivAccounts.find(item => item.accountId === event.target.value); if (account) setEnvironment(account.environment); setTestResult(null) }} className="market-input">
                  {derivAccounts.map(account => <option key={account.accountId} value={account.accountId}>{account.accountId} · {account.environment.toUpperCase()} {account.currency ? `· ${account.currency}` : ''}</option>)}
                </select>
              </Field>
              <p className="mt-2 text-[10px] text-muted">Select the exact account you want to verify and use for trading. Click Test & connect after changing selection.</p>
            </div>
          )}

          {selected.id === 'deriv' && (
            <div className="mt-4 grid gap-3 rounded-lg border border-accent/20 bg-[#080C12] p-4">
              <Field label="Deriv App ID">
                <input
                  value={derivAppId}
                  onChange={event => {
                    const value = event.target.value
                    setDerivAppId(value)
                    writeDerivSession(value.trim(), derivToken.trim())
                  }}
                  inputMode="numeric"
                  placeholder="Your Deriv application ID"
                  className="market-input"
                  autoComplete="off"
                />
              </Field>
              <Field label="Personal Access Token">
                <input
                  value={derivToken}
                  onChange={event => {
                    const value = event.target.value
                    setDerivToken(value)
                    writeDerivSession(derivAppId.trim(), value.trim())
                  }}
                  type="password"
                  placeholder="Paste your Deriv API token"
                  className="market-input"
                  autoComplete="off"
                />
              </Field>
              <p className="text-[10px] leading-relaxed text-muted">
                Token stays in this browser session only (sessionStorage). It is never written to IndexedDB, localStorage, or server logs.
                Prefer server env <span className="font-mono">DERIV_APP_ID</span> / <span className="font-mono">DERIV_API_TOKEN</span> for long-lived server jobs.
              </p>
            </div>
          )}

          <div className="mt-4 rounded-lg border border-border bg-[#080C12] p-4">
            <div className="flex items-start gap-2">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
              <div>
                <div className="text-xs font-semibold text-white">Connection requirements</div>
                <p className="mt-1 text-[11px] leading-relaxed text-muted">{selected.warning}</p>
              </div>
            </div>
            {selected.id !== 'deriv' && selected.credentials.map(credential => (
              <div key={credential} className="mt-2 border-t border-border pt-2 text-[10px] font-mono text-muted">Required configuration: {credential}</div>
            ))}
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            <button onClick={testConnection} disabled={testing || !canTestConnect} className="flex h-9 items-center gap-2 rounded-md bg-accent px-4 text-xs font-bold text-[#080C12] disabled:opacity-50">
              {testing ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Link2 className="h-3.5 w-3.5" />}
              {canTestConnect ? 'Test & connect' : 'Adapter pending'}
            </button>
            <button onClick={diagnoseConnection} disabled={diagnosing} className="flex h-9 items-center gap-2 rounded-md border border-border px-4 text-xs font-mono text-muted hover:text-white disabled:opacity-50">
              {diagnosing ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Stethoscope className="h-3.5 w-3.5" />}
              Diagnose
            </button>
          </div>
          {!canTestConnect && (
            <p className="mt-2 text-[10px] text-[#E9A23B]">Catalog placeholder only — no verified API adapter is registered for this broker.</p>
          )}
          {selected.capabilities.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1">
              {selected.capabilities.map(capability => (
                <span key={capability} className="rounded border border-border px-2 py-0.5 font-mono text-[8px] uppercase text-muted">{capability.replaceAll('_', ' ')}</span>
              ))}
            </div>
          )}
          {diagnoseReport && (
            <pre className="mt-3 whitespace-pre-wrap rounded-lg border border-border bg-[#080C12] px-3 py-2 text-[10px] leading-relaxed text-muted">{diagnoseReport}</pre>
          )}

          {testResult && (
            <div className={`mt-4 flex items-start gap-2 rounded-lg border px-4 py-3 text-xs ${testResult.status === 'connected' ? 'border-[#20C997]/20 bg-[#20C997]/10 text-[#20C997]' : 'border-[#E9A23B]/20 bg-[#E9A23B]/10 text-[#E9A23B]'}`}>
              {testResult.status === 'connected' ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />}
              <div>
                <div className="font-mono font-semibold uppercase">{testResult.status.replaceAll('_', ' ')}</div>
                <div className="mt-1 leading-relaxed text-muted">{testResult.message}</div>
              </div>
            </div>
          )}
        </section>

        <aside className="workstation-panel p-4">
          <div className="workstation-label">Configured connections</div>
          <div className="mt-2 rounded-md border border-accent/20 bg-accent/5 px-3 py-2 text-[10px] font-mono text-accent">ACTIVE ACCOUNT · {activeAccount ? `${activeAccount.brokerId.toUpperCase()} / ${activeAccount.accountId} / ${activeAccount.environment.toUpperCase()}` : 'NONE SELECTED'}</div>
          <div className="mt-3 space-y-2">
            {connections.length === 0 ? (
              <div className="rounded-lg border border-border px-3 py-5 text-center text-xs text-muted">No verified connection</div>
            ) : connections.map(connection => (
              <div key={connection.id} className="rounded-lg border border-border bg-[#080C12] p-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-white">{connection.nickname || connection.brokerName}</div>
                    <div className="mt-1 text-[9px] font-mono uppercase text-muted">{connection.brokerName} · {connection.environment} · {connection.status.replaceAll('_', ' ')}</div>
                    {connection.accountId && <div className="mt-1 text-[10px] font-mono text-muted">Account ID: {connection.accountId}</div>}
                    {connection.lastSync && <div className="mt-1 text-[10px] font-mono text-muted">Last sync: {new Date(connection.lastSync).toLocaleString()} · {connection.lastSyncStatus || 'n/a'}</div>}
                    {activeAccount?.brokerId === connection.brokerId && activeAccount.accountId === connection.accountId && activeAccount.environment === connection.environment && <div className="mt-2 inline-flex rounded border border-[#20C997]/20 bg-[#20C997]/10 px-2 py-1 text-[9px] font-mono text-[#20C997]">ACTIVE TRADING ACCOUNT</div>}
                    <div className="mt-2 flex gap-1">
                      <input
                        value={renameDraft[connection.id] ?? connection.nickname ?? ''}
                        onChange={event => setRenameDraft(prev => ({ ...prev, [connection.id]: event.target.value }))}
                        placeholder="Nickname in SMRT"
                        className="market-input h-8 text-[10px]"
                      />
                      <button type="button" onClick={() => void renameConnection(connection)} className="rounded-md border border-border px-2 text-[9px] font-mono text-muted hover:text-white">Rename</button>
                    </div>
                  </div>
                  <button onClick={() => removeConnection(connection)} className="text-muted hover:text-[#F06470]" aria-label="Remove connection"><Trash2 className="h-3.5 w-3.5" /></button>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {connection.status === 'disconnected' && (
                    <button onClick={() => reconnectConnection(connection)} className="flex items-center gap-1.5 rounded-md border border-accent/30 px-2.5 py-1.5 text-[10px] font-mono text-accent hover:bg-accent/10">
                      <RefreshCw className="h-3 w-3" /> Reconnect
                    </button>
                  )}
                  {connection.accountId && (connection.status === 'connected' || connection.status === 'synchronization_error') && (
                    <button onClick={() => synchronizeConnection(connection)} disabled={syncing} className="flex items-center gap-1.5 rounded-md border border-accent/30 px-2.5 py-1.5 text-[10px] font-mono text-accent hover:bg-accent/10 disabled:opacity-50">
                      <RefreshCw className={`h-3 w-3 ${syncing ? 'animate-spin' : ''}`} /> Synchronize
                    </button>
                  )}
                  {connection.status === 'connected' && connection.accountId && !(activeAccount?.brokerId === connection.brokerId && activeAccount.accountId === connection.accountId && activeAccount.environment === connection.environment) && <button onClick={() => activateAccount(connection)} className="flex items-center gap-1.5 rounded-md border border-accent/30 px-2.5 py-1.5 text-[10px] font-mono text-accent hover:bg-accent/10">Set active</button>}
                  <button onClick={() => updateConnectionStatus(connection, 'disconnected')} className="flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 text-[10px] font-mono text-muted hover:text-white">
                    <Unlink className="h-3 w-3" /> Disconnect
                  </button>
                </div>
              </div>
            ))}
          </div>
          {syncReport && <div className="mt-3 rounded-lg border border-border bg-[#080C12] px-3 py-2 text-[11px] text-muted">{syncReport}</div>}
        </aside>
      </div>


      <AccountSnapshotsPanel snapshots={snapshots} connections={connections} onSync={synchronizeConnection} syncing={syncing} />

      {events.length > 0 && (
        <section className="workstation-panel p-4">
          <div className="workstation-label">Connection event log</div>
          <div className="mt-3 space-y-2">
            {events.map(event => (
              <div key={event.id} className="rounded border border-border px-3 py-2 text-[10px] text-muted">
                <span className="font-mono text-white">{event.operation.toUpperCase()}</span>
                {' · '}
                <span className="font-mono">{event.result}</span>
                {' · '}
                {event.brokerId}
                {event.accountId ? ` / ${event.accountId}` : ''}
                <div className="mt-1">{event.message}</div>
                <div className="mt-1 font-mono text-[9px]">{new Date(event.createdAt).toLocaleString()}{event.correlationId ? ` · ${event.correlationId}` : ''}</div>
              </div>
            ))}
          </div>
        </section>
      )}

      {activeAccount?.brokerId === 'deriv' && (
        <DerivAccountPanel appId={derivAppId} token={derivToken} accountId={activeAccount.accountId} environment={activeAccount.environment} />
      )}

      {(activeAccount?.brokerId === 'oanda' || selected.id === 'oanda') && (
        <section className="space-y-3">
          <div className="workstation-panel p-4">
            <div className="workstation-label">Execution secret (optional)</div>
            <p className="mt-1 text-[10px] text-muted">Required only when server has SMRT_EXECUTION_SECRET set. Stored in sessionStorage for this browser session.</p>
            <div className="mt-2 flex gap-2">
              <input
                type="password"
                value={executionSecret}
                onChange={event => {
                  setExecutionSecret(event.target.value)
                  setExecutionSecretSession(event.target.value)
                }}
                placeholder="x-smrt-execution-secret"
                className="market-input flex-1"
                autoComplete="off"
              />
              <button type="button" onClick={() => void refreshOandaStatus()} className="rounded-md border border-accent/30 px-3 text-[10px] font-mono text-accent">Refresh status</button>
            </div>
          </div>
          <div className="workstation-panel p-4">
            <div className="workstation-label">OANDA account status</div>
            {oandaStatus ? (
              <div className="mt-2 space-y-1 text-xs text-muted">
                <div className="font-mono text-white">
                  {oandaStatus.connected ? 'CONNECTED' : oandaStatus.configured ? 'CONFIGURED · NOT CONNECTED' : 'NOT CONFIGURED'}
                  {' · '}
                  {oandaStatus.environment.toUpperCase()}
                </div>
                {oandaStatus.accountId && <div className="font-mono">Account {oandaStatus.accountId}</div>}
                {oandaStatus.connected && oandaStatus.balance != null && (
                  <div className="font-mono text-white">Balance {oandaStatus.balance} {oandaStatus.currency}</div>
                )}
                {oandaStatus.message && <div>{oandaStatus.message}</div>}
                <div className="text-[10px]">Live execution: {oandaStatus.liveExecutionEnabled ? 'ENABLED' : 'DISABLED'}</div>
              </div>
            ) : (
              <div className="mt-2 text-xs text-muted">Loading OANDA status…</div>
            )}
          </div>
          <BrokerOrderForm
            connected={!!oandaStatus?.connected}
            environment={oandaStatus?.environment ?? 'practice'}
            liveExecutionEnabled={!!oandaStatus?.liveExecutionEnabled}
          />
        </section>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="workstation-panel p-4">
          <div className="workstation-label">Global position control</div>
          <p className="mt-2 text-xs leading-relaxed text-muted">Fetching and closing positions is enabled only after a broker adapter confirms live account positions. No pending order is touched by this action.</p>
          <button onClick={closeAllPositions} disabled={connectedCount === 0} className="mt-4 rounded-md border border-[#F06470]/30 bg-[#F06470]/10 px-4 py-2 text-xs font-mono font-semibold text-[#F06470] disabled:cursor-not-allowed disabled:opacity-40">
            CLOSE ALL POSITIONS
          </button>
          {closeReport && <div className="mt-3 rounded-lg border border-border bg-[#080C12] px-3 py-2 text-[11px] text-muted">{closeReport}</div>}
        </section>
        <section className="workstation-panel p-4">
          <div className="workstation-label">Pending orders</div>
          <p className="mt-2 text-xs leading-relaxed text-muted">Cancellation is a separate verified action. It is not available without a connected adapter exposing pending-order capabilities.</p>
          <button disabled className="mt-4 rounded-md border border-border px-4 py-2 text-xs font-mono text-muted opacity-40">CANCEL ALL PENDING ORDERS</button>
        </section>
      </div>
    </div>
  )
}

function SummaryMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-h-[76px] bg-[#101824] px-4 py-3">
      <div className="workstation-label">{label}</div>
      <div className="mt-3 font-mono text-lg font-semibold text-white">{value}</div>
    </div>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block"><span className="mb-2 block text-xs font-mono uppercase text-muted">{label}</span>{children}</label>
}
