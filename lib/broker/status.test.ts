import { describe, expect, it } from 'vitest'
import { BROKER_CATALOG } from './core'
import { mapConnectionStatus, mapTestResultToUiStatus, providerKind } from './status'

describe('broker status mapping', () => {
  it('never treats pending adapters as connected', () => {
    const ctrader = BROKER_CATALOG.find(entry => entry.id === 'ctrader')!
    expect(mapConnectionStatus('connected', ctrader, false)).toBe('API_ACCESS_REQUIRED')
    expect(providerKind(ctrader)).toBe('platform')
  })

  it('maps bridge without config to CONFIGURATION_REQUIRED', () => {
    const mt5 = BROKER_CATALOG.find(entry => entry.id === 'mt5')!
    expect(mapConnectionStatus(undefined, mt5, false)).toBe('CONFIGURATION_REQUIRED')
    expect(mapConnectionStatus('disconnected', mt5, true)).toBe('BRIDGE_OFFLINE')
  })

  it('maps authenticated connection to CONNECTED', () => {
    const oanda = BROKER_CATALOG.find(entry => entry.id === 'oanda')!
    expect(mapConnectionStatus('connected', oanda, true)).toBe('CONNECTED')
    expect(mapTestResultToUiStatus('authentication_error')).toBe('AUTHENTICATION_FAILED')
  })

  it('classifies binance/bybit as exchanges', () => {
    expect(providerKind(BROKER_CATALOG.find(entry => entry.id === 'binance')!)).toBe('exchange')
    expect(providerKind(BROKER_CATALOG.find(entry => entry.id === 'bybit')!)).toBe('exchange')
  })
})
