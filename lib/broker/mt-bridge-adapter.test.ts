import { describe, expect, it } from 'vitest'
import { parseBridgeEnvironment } from './mt-bridge-adapter'

describe('parseBridgeEnvironment', () => {
  it('reads MT5 trade mode codes', () => {
    expect(parseBridgeEnvironment({ tradeMode: 0 })).toBe('demo')
    expect(parseBridgeEnvironment({ tradeMode: 2 })).toBe('real')
  })
  it('reads explicit environment labels', () => {
    expect(parseBridgeEnvironment({ environment: 'Live' })).toBe('real')
    expect(parseBridgeEnvironment({ environment: 'demo' })).toBe('demo')
  })
  it('returns undefined when the bridge does not report a mode', () => {
    expect(parseBridgeEnvironment({ balance: 100 })).toBeUndefined()
    expect(parseBridgeEnvironment(null)).toBeUndefined()
  })
})
