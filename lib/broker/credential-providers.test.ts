import { describe, expect, it } from 'vitest'
import { testProviderCredentials, validateCredentialInput } from './credential-providers'

function fakeFetch(routes: Record<string, { status: number; body: unknown }>) {
  const calls: string[] = []
  const impl = async (url: string) => {
    calls.push(url)
    const match = Object.keys(routes).find(key => url.includes(key))
    const route = match ? routes[match] : { status: 404, body: {} }
    return new Response(JSON.stringify(route.body), { status: route.status, headers: { 'content-type': 'application/json' } })
  }
  return { impl, calls }
}

const binanceCreds = { apiKey: 'key-1234', apiSecret: 'secret' }
const bybitCreds = { apiKey: 'key-1234', apiSecret: 'secret' }
const oandaCreds = { apiToken: 'token-abcd' }

describe('validateCredentialInput', () => {
  it('requires mandatory fields and allows the optional OANDA account id', () => {
    expect(validateCredentialInput('binance', { apiKey: 'a' }).ok).toBe(false)
    expect(validateCredentialInput('oanda', { apiToken: 't' }).ok).toBe(true)
  })

  it('rejects malformed OANDA account identifiers', () => {
    expect(validateCredentialInput('oanda', { apiToken: 't', accountId: 'bad' }).ok).toBe(false)
    expect(validateCredentialInput('oanda', { apiToken: 't', accountId: '001-001-1234567-001' }).ok).toBe(true)
  })
})

describe('testProviderCredentials (fake transport, real response contracts)', () => {
  it('Binance demo uses the testnet host and reads the spot account', async () => {
    const { impl, calls } = fakeFetch({
      'testnet.binance.vision/api/v3/account': {
        status: 200,
        body: { canTrade: true, canWithdraw: false, balances: [{ asset: 'USDT', free: '100', locked: '5' }, { asset: 'BTC', free: '0', locked: '0' }] },
      },
    })
    const result = await testProviderCredentials('binance', 'demo', binanceCreds, impl)
    expect(calls[0]).toContain('https://testnet.binance.vision/api/v3/account?')
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.accounts[0].balance).toBe(105)
      expect(result.accounts[0].assets).toEqual([{ asset: 'USDT', total: 105 }])
    }
  })

  it('Binance refuses keys with withdrawal enabled', async () => {
    const { impl } = fakeFetch({ 'api/v3/account': { status: 200, body: { canWithdraw: true, balances: [] } } })
    const result = await testProviderCredentials('binance', 'demo', binanceCreds, impl)
    expect(result).toMatchObject({ ok: false, code: 'permission_refused' })
  })

  it('Binance real refuses keys with trading enabled', async () => {
    const { impl } = fakeFetch({ 'api.binance.com/api/v3/account': { status: 200, body: { canTrade: true, balances: [] } } })
    const result = await testProviderCredentials('binance', 'real', binanceCreds, impl)
    expect(result).toMatchObject({ ok: false, code: 'permission_refused' })
  })

  it('Binance 401 yields an explicit authentication error', async () => {
    const { impl } = fakeFetch({ 'api/v3/account': { status: 401, body: { code: -2015, msg: 'Invalid API-key' } } })
    const result = await testProviderCredentials('binance', 'demo', binanceCreds, impl)
    expect(result).toMatchObject({ ok: false, code: 'auth_failed', status: 401 })
    if (!result.ok) expect(result.message).toContain('Invalid API-key')
  })

  it('Bybit refuses a key with Wallet Withdraw permission', async () => {
    const { impl } = fakeFetch({
      '/v5/user/query-api': { status: 200, body: { retCode: 0, result: { readOnly: 0, permissions: { Wallet: ['Withdraw'] } } } },
    })
    const result = await testProviderCredentials('bybit', 'demo', bybitCreds, impl)
    expect(result).toMatchObject({ ok: false, code: 'permission_refused' })
  })

  it('Bybit real requires a read-only key', async () => {
    const { impl } = fakeFetch({
      '/v5/user/query-api': { status: 200, body: { retCode: 0, result: { readOnly: 0, permissions: {} } } },
    })
    const result = await testProviderCredentials('bybit', 'real', bybitCreds, impl)
    expect(result).toMatchObject({ ok: false, code: 'permission_refused' })
  })

  it('Bybit demo reads the unified wallet from the demo host', async () => {
    const { impl, calls } = fakeFetch({
      '/v5/user/query-api': { status: 200, body: { retCode: 0, result: { readOnly: 1, permissions: {} } } },
      '/v5/account/wallet-balance': {
        status: 200,
        body: { retCode: 0, result: { list: [{ totalEquity: '1000.5', totalWalletBalance: '900', totalAvailableBalance: '800', coin: [{ coin: 'USDT', walletBalance: '900' }] }] } },
      },
    })
    const result = await testProviderCredentials('bybit', 'demo', bybitCreds, impl)
    expect(calls.every(url => url.startsWith('https://api-demo.bybit.com'))).toBe(true)
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.accounts[0]).toMatchObject({ currency: 'USD', equity: 1000.5, balance: 900 })
  })

  it('OANDA rejects an account id that the token cannot access', async () => {
    const { impl } = fakeFetch({
      'api-fxpractice.oanda.com/v3/accounts': { status: 200, body: { accounts: [{ id: '101-001-1111111-001' }] } },
    })
    const result = await testProviderCredentials('oanda', 'demo', { ...oandaCreds, accountId: '001-001-9999999-001' }, impl)
    expect(result).toMatchObject({ ok: false, code: 'no_accounts' })
  })

  it('OANDA 401 on the practice host reports the environment mismatch hint', async () => {
    const { impl } = fakeFetch({ 'api-fxpractice.oanda.com': { status: 401, body: { errorMessage: 'Insufficient authorization' } } })
    const result = await testProviderCredentials('oanda', 'demo', oandaCreds, impl)
    expect(result).toMatchObject({ ok: false, code: 'auth_failed' })
    if (!result.ok) expect(result.message).toContain('environnement démo')
  })

  it('OANDA live reads summaries only with GET requests on the live host', async () => {
    const { impl, calls } = fakeFetch({
      'api-fxtrade.oanda.com/v3/accounts/': { status: 200, body: { account: { currency: 'EUR', balance: '50', NAV: '51', marginAvailable: '40', marginUsed: '10', unrealizedPL: '1', openTradeCount: 1, openPositionCount: 1 } } },
      'api-fxtrade.oanda.com/v3/accounts': { status: 200, body: { accounts: [{ id: '001-001-1234567-001' }] } },
    })
    const result = await testProviderCredentials('oanda', 'real', oandaCreds, impl)
    expect(calls.every(url => url.startsWith('https://api-fxtrade.oanda.com'))).toBe(true)
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.accounts[0]).toMatchObject({ accountId: '001-001-1234567-001', currency: 'EUR', equity: 51 })
  })

  it('reports network failures without leaking credentials', async () => {
    const impl = async () => { throw new TypeError('fetch failed token-abcd') }
    const result = await testProviderCredentials('oanda', 'demo', oandaCreds, impl)
    expect(result).toMatchObject({ ok: false, code: 'network_error', status: 502 })
    if (!result.ok) expect(result.message).not.toContain('token-abcd')
  })
})
