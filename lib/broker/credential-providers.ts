import { binanceSignedQuery, bybitSign } from './exchange-sign'
import { CREDENTIAL_BROKERS, type CredentialBrokerId, type CredentialEnvironment, type DiscoveredAccount, type ProviderTestResult } from './credential-catalog'

export * from './credential-catalog'

/**
 * Official-API credential checks for providers that authenticate with API keys/tokens.
 * Every check performs a real authenticated GET against the provider. No response is simulated.
 * Only read endpoints are used. Keys with withdrawal permission are always refused.
 * Secrets are never included in returned messages.
 */

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

const TIMEOUT_MS = 12000
const MAX_OANDA_ACCOUNTS = 20

function numeric(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    if (Number.isFinite(parsed)) return parsed
  }
  return undefined
}

async function request(fetchImpl: FetchLike, url: string, init: RequestInit = {}) {
  try {
    const response = await fetchImpl(url, { cache: 'no-store', ...init, signal: AbortSignal.timeout(TIMEOUT_MS) })
    const body = await response.json().catch(() => null)
    return { ok: response.ok, status: response.status, body }
  } catch (error) {
    const name = error instanceof Error ? error.name : 'Error'
    throw new ProviderNetworkError(name === 'TimeoutError' ? 'Délai dépassé lors de la requête au fournisseur.' : 'Connexion au fournisseur impossible.')
  }
}

class ProviderNetworkError extends Error {}

function failure(status: number, code: Extract<ProviderTestResult, { ok: false }>['code'], message: string): ProviderTestResult {
  return { ok: false, status, code, message }
}

function mapHttpFailure(status: number, providerMessage: string | undefined, environment: CredentialEnvironment, provider: string): ProviderTestResult {
  if (status === 401 || status === 403) {
    const hint = environment === 'real'
      ? 'Vérifiez que la clé est créée pour le compte réel et que l’adresse IP est autorisée.'
      : 'Vérifiez que la clé est créée pour l’environnement démo et que l’adresse IP est autorisée.'
    return failure(status, status === 403 ? 'permission_refused' : 'auth_failed',
      `${provider} a refusé l’authentification (HTTP ${status}${providerMessage ? ` : ${providerMessage}` : ''}). ${hint}`)
  }
  return failure(status, 'provider_error', `${provider} a répondu HTTP ${status}${providerMessage ? ` : ${providerMessage}` : ''}.`)
}

/* ---------- Binance (signed REST, spot) ---------- */

export async function testBinance(
  environment: CredentialEnvironment,
  creds: Record<string, string>,
  fetchImpl: FetchLike = fetch,
): Promise<ProviderTestResult> {
  const base = environment === 'demo' ? 'https://testnet.binance.vision' : 'https://api.binance.com'
  const query = binanceSignedQuery({ timestamp: Date.now(), recvWindow: 5000 }, creds.apiSecret)
  const { ok, status, body } = await request(fetchImpl, `${base}/api/v3/account?${query}`, {
    headers: { 'X-MBX-APIKEY': creds.apiKey },
  })
  const providerMessage = typeof body?.msg === 'string' ? body.msg : undefined
  if (!ok) return mapHttpFailure(status, providerMessage, environment, 'Binance')
  if (body?.canWithdraw === true) {
    return failure(403, 'permission_refused',
      'Clé refusée : la permission de retrait est activée. Recréez une clé API sans retrait.')
  }
  if (body?.canTrade === true && environment === 'real') {
    return failure(403, 'permission_refused',
      'Clé refusée : la permission de trading est activée sur un compte réel. Utilisez une clé en lecture seule.')
  }
  const balances: Record<string, unknown>[] = Array.isArray(body?.balances) ? body.balances : []
  const nonZero = balances
    .map(row => ({ asset: String(row.asset), total: (numeric(row.free) ?? 0) + (numeric(row.locked) ?? 0), free: numeric(row.free) ?? 0, locked: numeric(row.locked) ?? 0 }))
    .filter(row => row.total > 0)
  const usdt = nonZero.find(row => row.asset === 'USDT')
  const notes = ['Spot uniquement : les positions futures ne sont pas inclues.']
  const others = nonZero.filter(row => row.asset !== 'USDT')
  if (others.length > 0) notes.push(`${others.length} autre(s) actif(s) détenu(s) non valorisé(s).`)
  if (!usdt) notes.push('Aucun solde USDT : le solde n’est pas converti.')
  const account: DiscoveredAccount = {
    accountId: 'spot',
    label: `Binance Spot (${environment === 'demo' ? 'testnet' : 'réel'})`,
    environment,
    currency: usdt ? 'USDT' : undefined,
    balance: usdt ? usdt.total : undefined,
    equity: usdt ? usdt.total : undefined,
    freeMargin: usdt ? usdt.free : undefined,
    usedMargin: usdt ? usdt.locked : undefined,
    assets: nonZero.map(row => ({ asset: row.asset, total: row.total })),
    notes,
    retrievedAt: new Date().toISOString(),
  }
  const permissions = [
    'lecture',
    body?.canTrade === true ? 'trading (démo uniquement)' : 'trading désactivé',
    'retrait refusé',
  ]
  return { ok: true, message: 'Binance : authentification réussie, compte spot lu.', permissions, accounts: [account] }
}

/* ---------- Bybit (signed REST, unified account) ---------- */

async function bybitGet(
  base: string,
  path: string,
  query: string,
  creds: Record<string, string>,
  fetchImpl: FetchLike,
) {
  const timestamp = Date.now().toString()
  const recvWindow = '5000'
  const sign = bybitSign(`${timestamp}${creds.apiKey}${recvWindow}${query}`, creds.apiSecret)
  const url = `${base}${path}${query ? `?${query}` : ''}`
  return request(fetchImpl, url, {
    headers: {
      'X-BAPI-API-KEY': creds.apiKey,
      'X-BAPI-SIGN': sign,
      'X-BAPI-TIMESTAMP': timestamp,
      'X-BAPI-RECV-WINDOW': recvWindow,
    },
  })
}

export async function testBybit(
  environment: CredentialEnvironment,
  creds: Record<string, string>,
  fetchImpl: FetchLike = fetch,
): Promise<ProviderTestResult> {
  const base = environment === 'demo' ? 'https://api-demo.bybit.com' : 'https://api.bybit.com'
  const keyInfo = await bybitGet(base, '/v5/user/query-api', '', creds, fetchImpl)
  if (!keyInfo.ok || keyInfo.body?.retCode !== 0) {
    const msg = typeof keyInfo.body?.retMsg === 'string' ? keyInfo.body.retMsg : undefined
    return mapHttpFailure(keyInfo.status, msg, environment, 'Bybit')
  }
  const result = keyInfo.body?.result ?? {}
  const wallet: unknown[] = Array.isArray(result?.permissions?.Wallet) ? result.permissions.Wallet : []
  if (wallet.includes('Withdraw')) {
    return failure(403, 'permission_refused',
      'Clé refusée : la permission de retrait (Wallet › Withdraw) est activée. Recréez une clé sans retrait.')
  }
  const readOnly = result?.readOnly === 1
  if (!readOnly && environment === 'real') {
    return failure(403, 'permission_refused',
      'Clé refusée : la clé n’est pas en lecture seule sur un compte réel. Recréez une clé en lecture seule.')
  }

  const walletRes = await bybitGet(base, '/v5/account/wallet-balance', 'accountType=UNIFIED', creds, fetchImpl)
  if (!walletRes.ok || walletRes.body?.retCode !== 0) {
    const msg = typeof walletRes.body?.retMsg === 'string' ? walletRes.body.retMsg : undefined
    return mapHttpFailure(walletRes.status, msg, environment, 'Bybit')
  }
  const row = walletRes.body?.result?.list?.[0]
  const notes: string[] = []
  if (!row) notes.push('Aucun compte Unified retourné par Bybit.')
  const coins: Record<string, unknown>[] = Array.isArray(row?.coin) ? row.coin : []
  const account: DiscoveredAccount = {
    accountId: 'unified',
    label: `Bybit Unified (${environment === 'demo' ? 'démo' : 'réel'})`,
    environment,
    currency: 'USD',
    balance: numeric(row?.totalWalletBalance),
    equity: numeric(row?.totalEquity),
    freeMargin: numeric(row?.totalAvailableBalance),
    usedMargin: numeric(row?.totalInitialMargin),
    floatingPnl: numeric(row?.totalPerpUPL),
    assets: coins
      .map(c => ({ asset: String(c.coin), total: numeric(c.walletBalance) ?? 0 }))
      .filter(c => c.total > 0),
    notes: [...notes, 'Valorisations Bybit exprimées en USD.'],
    retrievedAt: new Date().toISOString(),
  }
  return {
    ok: true,
    message: 'Bybit : authentification réussie, compte Unified lu.',
    permissions: [readOnly ? 'lecture seule' : 'écriture (démo uniquement)', 'retrait refusé'],
    accounts: row ? [account] : [],
  }
}

/* ---------- OANDA (v20 REST, bearer token) ---------- */

export async function testOanda(
  environment: CredentialEnvironment,
  creds: Record<string, string>,
  fetchImpl: FetchLike = fetch,
): Promise<ProviderTestResult> {
  const base = environment === 'demo' ? 'https://api-fxpractice.oanda.com' : 'https://api-fxtrade.oanda.com'
  const headers = { Authorization: `Bearer ${creds.apiToken}`, Accept: 'application/json' }
  const list = await request(fetchImpl, `${base}/v3/accounts`, { headers })
  const providerMessage = typeof list.body?.errorMessage === 'string' ? list.body.errorMessage : undefined
  if (!list.ok) return mapHttpFailure(list.status, providerMessage, environment, 'OANDA')

  const accessible: string[] = Array.isArray(list.body?.accounts)
    ? list.body.accounts.map((a: { id?: unknown }) => String(a.id)).filter(Boolean)
    : []
  if (accessible.length === 0) {
    return failure(404, 'no_accounts', 'OANDA : le token est valide mais n’expose aucun compte.')
  }
  if (creds.accountId && !accessible.includes(creds.accountId)) {
    return failure(404, 'no_accounts',
      `OANDA : le compte ${creds.accountId} n’est pas accessible avec ce token (comptes accessibles : ${accessible.join(', ')}).`)
  }
  const targets = creds.accountId ? [creds.accountId] : accessible.slice(0, MAX_OANDA_ACCOUNTS)

  const accounts: DiscoveredAccount[] = []
  for (const id of targets) {
    const summary = await request(fetchImpl, `${base}/v3/accounts/${encodeURIComponent(id)}/summary`, { headers })
    if (!summary.ok) return mapHttpFailure(summary.status, undefined, environment, 'OANDA')
    const a = summary.body?.account ?? {}
    accounts.push({
      accountId: id,
      label: `OANDA ${id} (${environment === 'demo' ? 'practice' : 'live'})`,
      environment,
      currency: typeof a.currency === 'string' ? a.currency : undefined,
      balance: numeric(a.balance),
      equity: numeric(a.NAV),
      freeMargin: numeric(a.marginAvailable),
      usedMargin: numeric(a.marginUsed),
      floatingPnl: numeric(a.unrealizedPL),
      notes: [
        `${a.openTradeCount ?? 0} trade(s) ouvert(s), ${a.openPositionCount ?? 0} position(s) ouverte(s).`,
        'Le token OANDA n’expose pas de niveau de permission ; SMRT n’envoie que des requêtes GET.',
      ],
      retrievedAt: new Date().toISOString(),
    })
  }
  return {
    ok: true,
    message: `OANDA : authentification réussie, ${accounts.length} compte(s) lu(s).`,
    permissions: ['lecture (GET uniquement)'],
    accounts,
  }
}

export async function testProviderCredentials(
  brokerId: CredentialBrokerId,
  environment: CredentialEnvironment,
  creds: Record<string, string>,
  fetchImpl: FetchLike = fetch,
): Promise<ProviderTestResult> {
  try {
    if (brokerId === 'binance') return await testBinance(environment, creds, fetchImpl)
    if (brokerId === 'bybit') return await testBybit(environment, creds, fetchImpl)
    return await testOanda(environment, creds, fetchImpl)
  } catch (error) {
    if (error instanceof ProviderNetworkError) return failure(502, 'network_error', error.message)
    return failure(500, 'provider_error', 'Erreur interne lors de la vérification du fournisseur.')
  }
}
