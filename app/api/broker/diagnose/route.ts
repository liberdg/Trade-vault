import { NextRequest, NextResponse } from 'next/server'
import { BROKER_CATALOG } from '@/lib/broker/core'
import { hasBrokerAdapter, getBrokerAdapter } from '@/lib/broker/registry'
import { mapConnectionStatus, providerKind, integrationLabel } from '@/lib/broker/status'
import { v4 as uuidv4 } from 'uuid'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

function envConfigured(brokerId: string): boolean {
  switch (brokerId) {
    case 'oanda':
      return !!(process.env.OANDA_API_TOKEN?.trim() && process.env.OANDA_ACCOUNT_ID?.trim())
    case 'deriv':
      return !!(process.env.DERIV_APP_ID?.trim() && process.env.DERIV_API_TOKEN?.trim())
    case 'mt5':
    case 'exness':
      return !!(process.env.MT5_BRIDGE_URL?.trim() && process.env.MT5_BRIDGE_TOKEN?.trim())
    case 'mt4':
      return !!(process.env.MT4_BRIDGE_URL?.trim() && process.env.MT4_BRIDGE_TOKEN?.trim())
    case 'binance':
      return !!(process.env.BINANCE_API_KEY?.trim() && process.env.BINANCE_API_SECRET?.trim())
    case 'bybit':
      return !!(process.env.BYBIT_API_KEY?.trim() && process.env.BYBIT_API_SECRET?.trim())
    default:
      return false
  }
}

export async function POST(request: NextRequest) {
  const correlationId = uuidv4()
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({
      correlationId,
      status: 'ERROR',
      message: 'Request body must be valid JSON.',
    }, { status: 400 })
  }

  const root = body && typeof body === 'object' ? body as Record<string, unknown> : {}
  const brokerId = typeof root.brokerId === 'string' ? root.brokerId.trim() : ''
  const entry = BROKER_CATALOG.find(item => item.id === brokerId)
  if (!entry) {
    return NextResponse.json({
      correlationId,
      status: 'NOT_SUPPORTED',
      message: 'Unknown broker.',
      checks: [],
    }, { status: 404 })
  }

  const checks: Array<{ name: string; ok: boolean; detail: string }> = []
  const configured = envConfigured(brokerId)
  checks.push({
    name: 'server_configuration',
    ok: entry.integrationStatus === 'official_api_pending' || entry.integrationStatus === 'no_public_adapter' ? false : configured || brokerId === 'deriv',
    detail: configured
      ? 'Required server environment variables are present.'
      : brokerId === 'deriv'
        ? 'Deriv can use session tokens from the client; server DERIV_* optional.'
        : 'Required server credentials are missing.',
  })

  checks.push({
    name: 'adapter_registered',
    ok: hasBrokerAdapter(brokerId) || brokerId === 'deriv',
    detail: hasBrokerAdapter(brokerId)
      ? 'Verified adapter is registered in the server registry.'
      : brokerId === 'deriv'
        ? 'Deriv uses dedicated OTP WebSocket routes (not the generic sync registry).'
        : 'No verified adapter is registered.',
  })

  checks.push({
    name: 'capabilities',
    ok: entry.capabilities.length > 0,
    detail: entry.capabilities.length
      ? `Declared capabilities: ${entry.capabilities.join(', ')}`
      : 'No capabilities declared — integration is not operational.',
  })

  let authOk = false
  let accountId: string | undefined
  let authDetail = 'Authentication check skipped (credentials unavailable or adapter pending).'

  if (hasBrokerAdapter(brokerId) && configured) {
    try {
      const adapter = getBrokerAdapter(brokerId)
      const validation = await adapter.validateConnection()
      authOk = validation.ok
      accountId = validation.accountId
      authDetail = validation.message
      checks.push({ name: 'authentication', ok: validation.ok, detail: validation.message })
      if (validation.ok && validation.accountId) {
        try {
          const sync = await adapter.synchronizeAccount(validation.accountId)
          checks.push({
            name: 'synchronization',
            ok: sync.status !== 'failed' && !!sync.balance,
            detail: sync.status === 'failed'
              ? sync.errors.join(' ')
              : `Sync ${sync.status}; balance ${sync.balance?.balance} ${sync.balance?.currency}`,
          })
        } catch (error) {
          checks.push({
            name: 'synchronization',
            ok: false,
            detail: error instanceof Error ? error.message : 'Synchronization probe failed.',
          })
        }
      }
    } catch (error) {
      checks.push({
        name: 'authentication',
        ok: false,
        detail: error instanceof Error ? error.message : 'Adapter validation failed.',
      })
    }
  } else if (brokerId === 'deriv') {
    checks.push({
      name: 'authentication',
      ok: false,
      detail: 'Run Test & connect with Deriv App ID + PAT (or configure DERIV_*). OTP WebSocket verification is required.',
    })
  } else if (entry.integrationStatus === 'bridge_required') {
    checks.push({
      name: 'bridge',
      ok: false,
      detail: configured
        ? 'Bridge credentials present but health check was not successful from this diagnose pass.'
        : 'Bridge URL/token missing. Install and authenticate the local terminal bridge.',
    })
  } else {
    checks.push({ name: 'authentication', ok: false, detail: authDetail })
  }

  const uiStatus = mapConnectionStatus(
    authOk ? 'connected' : configured ? 'disconnected' : 'disconnected',
    entry,
    configured,
  )

  return NextResponse.json({
    correlationId,
    brokerId,
    name: entry.name,
    providerKind: providerKind(entry),
    integrationStatus: entry.integrationStatus,
    integrationLabel: integrationLabel(entry.integrationStatus),
    connectionTypes: entry.connectionTypes,
    capabilities: entry.capabilities,
    serverConfigured: configured,
    status: uiStatus,
    accountId,
    checks,
    warning: entry.warning,
    diagnosedAt: new Date().toISOString(),
  })
}
