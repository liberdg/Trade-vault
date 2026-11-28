import type {
  BrokerAccountIdentity,
  BrokerAdapter,
  BrokerBalanceSnapshot,
  BrokerSyncResult,
} from './adapter'
import { BrokerConnectionError, buildFailedSync, catalogCapabilities } from './adapter'
import type { BrokerCapability } from './core'
import { bybitSign } from './exchange-sign'

function numeric(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    if (Number.isFinite(parsed)) return parsed
  }
  return undefined
}

/**
 * Bybit unified account adapter (read-only wallet).
 * Official signed REST GET /v5/account/wallet-balance.
 */
export class BybitAdapter implements BrokerAdapter {
  readonly brokerId = 'bybit'
  readonly capabilities: readonly BrokerCapability[] = catalogCapabilities('bybit')

  getCapabilities() {
    return [...this.capabilities]
  }

  private credentials() {
    const apiKey = process.env.BYBIT_API_KEY?.trim()
    const apiSecret = process.env.BYBIT_API_SECRET?.trim()
    if (!apiKey || !apiSecret) {
      throw new BrokerConnectionError('Bybit API key/secret are not configured on the server.', 'disconnected')
    }
    return { apiKey, apiSecret }
  }

  private async fetchWallet() {
    const { apiKey, apiSecret } = this.credentials()
    const timestamp = Date.now().toString()
    const recvWindow = '5000'
    const query = 'accountType=UNIFIED'
    const payload = `${timestamp}${apiKey}${recvWindow}${query}`
    const sign = bybitSign(payload, apiSecret)
    const response = await fetch(`https://api.bybit.com/v5/account/wallet-balance?${query}`, {
      cache: 'no-store',
      headers: {
        'X-BAPI-API-KEY': apiKey,
        'X-BAPI-SIGN': sign,
        'X-BAPI-TIMESTAMP': timestamp,
        'X-BAPI-RECV-WINDOW': recvWindow,
      },
      signal: AbortSignal.timeout(12000),
    })
    const body = await response.json().catch(() => null)
    return { response, body }
  }

  async validateConnection() {
    try {
      const { response, body } = await this.fetchWallet()
      const retCode = body?.retCode
      if (!response.ok || retCode !== 0) {
        return {
          ok: false,
          message: typeof body?.retMsg === 'string' ? body.retMsg : `Bybit returned HTTP ${response.status}.`,
        }
      }
      return {
        ok: true,
        message: 'Bybit unified wallet verified.',
        accountId: 'bybit-unified',
      }
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : 'Bybit validation failed.' }
    }
  }

  async getAccounts(): Promise<BrokerAccountIdentity[]> {
    const validation = await this.validateConnection()
    if (!validation.ok || !validation.accountId) return []
    return [{
      brokerId: 'bybit',
      accountId: validation.accountId,
      environment: 'real',
      currency: 'USDT',
      platform: 'bybit',
    }]
  }

  async getAccountDetails(accountId: string): Promise<BrokerAccountIdentity> {
    const accounts = await this.getAccounts()
    const match = accounts.find(account => account.accountId === accountId)
    if (!match) throw new BrokerConnectionError('Bybit account not found for the configured API key.', 'account_mismatch')
    return match
  }

  async getBalance(accountId: string): Promise<BrokerBalanceSnapshot> {
    await this.getAccountDetails(accountId)
    const { response, body } = await this.fetchWallet()
    if (!response.ok || body?.retCode !== 0) {
      throw new BrokerConnectionError(typeof body?.retMsg === 'string' ? body.retMsg : `Bybit HTTP ${response.status}`)
    }
    const list = body?.result?.list
    const account = Array.isArray(list) ? list[0] : null
    const totalEquity = numeric(account?.totalEquity)
    const totalWallet = numeric(account?.totalWalletBalance)
    if (totalEquity === undefined && totalWallet === undefined) {
      throw new BrokerConnectionError('Bybit wallet response did not include equity/balance fields.', 'synchronization_error')
    }
    return {
      balance: totalWallet ?? totalEquity!,
      equity: totalEquity ?? totalWallet,
      currency: 'USDT',
      retrievedAt: new Date().toISOString(),
      source: 'bybit.v5.account.wallet-balance',
    }
  }

  async synchronizeAccount(accountId: string): Promise<BrokerSyncResult> {
    const account: BrokerAccountIdentity = {
      brokerId: 'bybit',
      accountId,
      environment: 'real',
      platform: 'bybit',
    }
    try {
      const balance = await this.getBalance(accountId)
      account.currency = balance.currency
      return {
        status: 'synchronized',
        account,
        balance,
        capabilities: this.getCapabilities(),
        errors: [],
        synchronizedAt: new Date().toISOString(),
        incomplete: false,
      }
    } catch (error) {
      return buildFailedSync(account, this.getCapabilities(), [
        error instanceof Error ? error.message : 'Bybit synchronization failed.',
      ])
    }
  }
}

export function createBybitAdapter() {
  return new BybitAdapter()
}
