import type {
  BrokerAccountIdentity,
  BrokerAdapter,
  BrokerBalanceSnapshot,
  BrokerSyncResult,
} from './adapter'
import { BrokerConnectionError, buildFailedSync, catalogCapabilities } from './adapter'
import type { BrokerCapability } from './core'
import { binanceSignedQuery } from './exchange-sign'

function numeric(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    if (Number.isFinite(parsed)) return parsed
  }
  return undefined
}

/**
 * Binance spot account adapter (read-only).
 * Uses official signed REST GET /api/v3/account.
 * Trading is intentionally not exposed until trading permissions are explicitly enabled and tested.
 */
export class BinanceAdapter implements BrokerAdapter {
  readonly brokerId = 'binance'
  readonly capabilities: readonly BrokerCapability[] = catalogCapabilities('binance')

  getCapabilities() {
    return [...this.capabilities]
  }

  private credentials() {
    const apiKey = process.env.BINANCE_API_KEY?.trim()
    const apiSecret = process.env.BINANCE_API_SECRET?.trim()
    if (!apiKey || !apiSecret) {
      throw new BrokerConnectionError('Binance API key/secret are not configured on the server.', 'disconnected')
    }
    return { apiKey, apiSecret }
  }

  private async fetchAccount() {
    const { apiKey, apiSecret } = this.credentials()
    const timestamp = Date.now()
    const query = binanceSignedQuery({ timestamp, recvWindow: 5000 }, apiSecret)
    const response = await fetch(`https://api.binance.com/api/v3/account?${query}`, {
      cache: 'no-store',
      headers: { 'X-MBX-APIKEY': apiKey },
      signal: AbortSignal.timeout(12000),
    })
    const body = await response.json().catch(() => null)
    return { response, body }
  }

  async validateConnection() {
    try {
      const { response, body } = await this.fetchAccount()
      if (!response.ok) {
        const msg = typeof body?.msg === 'string' ? body.msg : `Binance returned HTTP ${response.status}.`
        return {
          ok: false,
          message: msg,
        }
      }
      const canTrade = body?.canTrade === true
      const accountId = `binance-spot:${canTrade ? 'trade' : 'read'}`
      return {
        ok: true,
        message: `Binance spot account verified (${canTrade ? 'trading permission present' : 'read-only permissions'}).`,
        accountId,
      }
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : 'Binance validation failed.' }
    }
  }

  async getAccounts(): Promise<BrokerAccountIdentity[]> {
    const validation = await this.validateConnection()
    if (!validation.ok || !validation.accountId) return []
    return [{
      brokerId: 'binance',
      accountId: validation.accountId,
      environment: 'real',
      currency: 'USDT',
      platform: 'binance',
    }]
  }

  async getAccountDetails(accountId: string): Promise<BrokerAccountIdentity> {
    const accounts = await this.getAccounts()
    const match = accounts.find(account => account.accountId === accountId)
    if (!match) throw new BrokerConnectionError('Binance account not found for the configured API key.', 'account_mismatch')
    return match
  }

  async getBalance(accountId: string): Promise<BrokerBalanceSnapshot> {
    await this.getAccountDetails(accountId)
    const { response, body } = await this.fetchAccount()
    if (!response.ok) throw new BrokerConnectionError(typeof body?.msg === 'string' ? body.msg : `Binance HTTP ${response.status}`)
    const balances = Array.isArray(body?.balances) ? body.balances : []
    const usdt = balances.find((row: Record<string, unknown>) => row.asset === 'USDT')
    const free = numeric(usdt?.free) ?? 0
    const locked = numeric(usdt?.locked) ?? 0
    const total = free + locked
    // Prefer USDT as reporting currency when present; otherwise sum is incomplete — report USDT free/locked only.
    if (!usdt) {
      throw new BrokerConnectionError(
        'Binance account has no USDT balance row. Multi-asset consolidated balance conversion is not implemented.',
        'synchronization_error',
      )
    }
    return {
      balance: total,
      equity: total,
      freeMargin: free,
      usedMargin: locked,
      currency: 'USDT',
      retrievedAt: new Date().toISOString(),
      source: 'binance.api.v3.account',
    }
  }

  async synchronizeAccount(accountId: string): Promise<BrokerSyncResult> {
    const account: BrokerAccountIdentity = {
      brokerId: 'binance',
      accountId,
      environment: 'real',
      platform: 'binance',
    }
    try {
      const balance = await this.getBalance(accountId)
      account.currency = balance.currency
      // Only the USDT row is reported; non-USDT spot assets are not valued, so the sync is partial.
      const { response, body } = await this.fetchAccount()
      const otherAssets = response.ok && Array.isArray(body?.balances)
        ? body.balances.filter((row: Record<string, unknown>) => row.asset !== 'USDT' && (numeric(row.free) ?? 0) + (numeric(row.locked) ?? 0) > 0).length
        : 0
      const errors = ['Spot balances synchronized. Futures positions are not included in this adapter.']
      if (otherAssets > 0) {
        errors.push(`${otherAssets} non-USDT spot asset(s) are held but not valued; the balance excludes them.`)
      }
      return {
        status: otherAssets > 0 ? 'partial' : 'synchronized',
        account,
        balance,
        positions: [],
        capabilities: this.getCapabilities(),
        errors,
        synchronizedAt: new Date().toISOString(),
        incomplete: otherAssets > 0,
      }
    } catch (error) {
      return buildFailedSync(account, this.getCapabilities(), [
        error instanceof Error ? error.message : 'Binance synchronization failed.',
      ])
    }
  }
}

export function createBinanceAdapter() {
  return new BinanceAdapter()
}
