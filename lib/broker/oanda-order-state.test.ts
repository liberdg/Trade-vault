import { describe, expect, it } from 'vitest'
import { buildClientOrderId, classifyOandaOrderResult, classifyOandaOrderState, isPriceFresh } from './oanda-order-state'

describe('classifyOandaOrderResult', () => {
  it('treats only a fill transaction as a confirmed fill', () => {
    expect(classifyOandaOrderResult({ orderCreateTransaction: {}, orderFillTransaction: {} })).toBe('filled')
    expect(classifyOandaOrderResult({ orderCreateTransaction: {} })).toBe('accepted')
  })

  it('reports cancels and rejects ahead of creates', () => {
    expect(classifyOandaOrderResult({ orderCreateTransaction: {}, orderCancelTransaction: {} })).toBe('canceled')
    expect(classifyOandaOrderResult({ orderCreateTransaction: {}, orderRejectTransaction: {} })).toBe('rejected')
  })

  it('returns uncertain for empty or missing payloads', () => {
    expect(classifyOandaOrderResult({})).toBe('uncertain')
    expect(classifyOandaOrderResult(null)).toBe('uncertain')
  })
})

describe('classifyOandaOrderState', () => {
  it('maps OANDA order states', () => {
    expect(classifyOandaOrderState('FILLED')).toBe('filled')
    expect(classifyOandaOrderState('CANCELLED')).toBe('canceled')
    expect(classifyOandaOrderState('PENDING')).toBe('accepted')
    expect(classifyOandaOrderState('SOMETHING_ELSE')).toBe('uncertain')
  })
})

describe('isPriceFresh', () => {
  const now = Date.parse('2026-01-05T12:00:00.000Z')
  it('accepts recent prices and rejects stale or missing ones', () => {
    expect(isPriceFresh('2026-01-05T11:59:30.000Z', now)).toBe(true)
    expect(isPriceFresh('2026-01-05T11:50:00.000Z', now)).toBe(false)
    expect(isPriceFresh(undefined, now)).toBe(false)
    expect(isPriceFresh('not-a-date', now)).toBe(false)
  })
})

describe('buildClientOrderId', () => {
  it('produces a sanitized, bounded client ID', () => {
    const id = buildClientOrderId('ab-cd_ef/../'.repeat(20))
    expect(id.startsWith('smrt-')).toBe(true)
    expect(id).toMatch(/^[A-Za-z0-9-]+$/)
    expect(id.length).toBeLessThanOrEqual(45)
  })
})
