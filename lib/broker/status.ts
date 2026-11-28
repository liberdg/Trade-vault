import type { BrokerConnectionStatus } from '@/types'
import type { BrokerCatalogEntry } from './core'

/** UI-facing connection lifecycle statuses derived from backend facts only. */
export type BrokerUiStatus =
  | 'CONNECTED'
  | 'DISCONNECTED'
  | 'CONNECTING'
  | 'AUTHENTICATION_FAILED'
  | 'RECONNECTING'
  | 'BRIDGE_OFFLINE'
  | 'CONFIGURATION_REQUIRED'
  | 'API_ACCESS_REQUIRED'
  | 'NOT_SUPPORTED'
  | 'ERROR'
  | 'SYNCHRONIZATION_ERROR'

export function integrationLabel(status: BrokerCatalogEntry['integrationStatus']): string {
  switch (status) {
    case 'real_adapter': return 'REAL ADAPTER'
    case 'bridge_required': return 'BRIDGE REQUIRED'
    case 'official_api_pending': return 'OFFICIAL API PENDING'
    case 'no_public_adapter': return 'NOT SUPPORTED'
    default: return status
  }
}

export function providerKind(entry: BrokerCatalogEntry): 'broker' | 'exchange' | 'platform' {
  if (entry.platform === 'binance' || entry.platform === 'bybit') return 'exchange'
  if (entry.platform === 'mt5' || entry.platform === 'mt4' || entry.platform === 'ctrader') return 'platform'
  return 'broker'
}

export function mapConnectionStatus(
  connectionStatus: BrokerConnectionStatus | undefined,
  entry: BrokerCatalogEntry,
  serverConfigured: boolean,
): BrokerUiStatus {
  if (entry.integrationStatus === 'official_api_pending') return 'API_ACCESS_REQUIRED'
  if (entry.integrationStatus === 'no_public_adapter') return 'NOT_SUPPORTED'
  if (entry.integrationStatus === 'bridge_required' && !serverConfigured) return 'CONFIGURATION_REQUIRED'
  if (!connectionStatus || connectionStatus === 'disconnected') {
    if (entry.integrationStatus === 'bridge_required') return serverConfigured ? 'BRIDGE_OFFLINE' : 'CONFIGURATION_REQUIRED'
    return 'DISCONNECTED'
  }
  switch (connectionStatus) {
    case 'connected': return 'CONNECTED'
    case 'connecting': return 'CONNECTING'
    case 'reconnecting': return 'RECONNECTING'
    case 'authentication_error': return 'AUTHENTICATION_FAILED'
    case 'permission_error': return 'ERROR'
    case 'synchronization_error': return 'SYNCHRONIZATION_ERROR'
    case 'execution_disabled': return 'CONNECTED'
    default: return 'ERROR'
  }
}

export function mapTestResultToUiStatus(status: string): BrokerUiStatus {
  switch (status) {
    case 'connected': return 'CONNECTED'
    case 'connecting': return 'CONNECTING'
    case 'authentication_error': return 'AUTHENTICATION_FAILED'
    case 'permission_error': return 'ERROR'
    case 'synchronization_error': return 'SYNCHRONIZATION_ERROR'
    case 'account_environment_mismatch': return 'ERROR'
    case 'account_mismatch': return 'ERROR'
    case 'disconnected': return 'DISCONNECTED'
    case 'invalid_request': return 'CONFIGURATION_REQUIRED'
    case 'connection_error': return 'BRIDGE_OFFLINE'
    default: return 'ERROR'
  }
}
