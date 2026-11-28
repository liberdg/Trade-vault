import { describe, expect, it } from 'vitest'
import { binanceSignedQuery, bybitSign } from './exchange-sign'

describe('exchange signing helpers', () => {
  it('produces a deterministic Binance HMAC query', () => {
    const query = binanceSignedQuery({ timestamp: 1700000000000, recvWindow: 5000 }, 'secret')
    expect(query).toContain('timestamp=1700000000000')
    expect(query).toContain('signature=')
    expect(query.split('signature=')[1]).toHaveLength(64)
  })

  it('produces a 64-char Bybit HMAC hex digest', () => {
    const digest = bybitSign('1700000000000key5000accountType=UNIFIED', 'secret')
    expect(digest).toHaveLength(64)
    expect(/^[a-f0-9]+$/.test(digest)).toBe(true)
  })
})
