// Client-safe credential metadata and validation (no Node-only imports).

export type CredentialBrokerId = 'binance' | 'bybit' | 'oanda'
export type CredentialEnvironment = 'demo' | 'real'

export interface CredentialField {
  key: string
  label: string
  secret: boolean
  optional?: boolean
  placeholder?: string
}

export const CREDENTIAL_BROKERS: Record<CredentialBrokerId, {
  name: string
  fields: CredentialField[]
  /** Field whose last characters are shown as a hint. */
  hintField: string
  help: string
}> = {
  binance: {
    name: 'Binance',
    hintField: 'apiKey',
    help: 'Créez une clé API en lecture seule (« Enable Reading » uniquement) dans Binance. Ne cochez jamais le retrait.',
    fields: [
      { key: 'apiKey', label: 'API Key', secret: false },
      { key: 'apiSecret', label: 'API Secret', secret: true },
    ],
  },
  bybit: {
    name: 'Bybit',
    hintField: 'apiKey',
    help: 'Créez une clé API en lecture seule (Read-only) dans Bybit. Le retrait ne doit pas être activé.',
    fields: [
      { key: 'apiKey', label: 'API Key', secret: false },
      { key: 'apiSecret', label: 'API Secret', secret: true },
    ],
  },
  oanda: {
    name: 'OANDA',
    hintField: 'apiToken',
    help: 'Générez un token personnel dans le portail OANDA (practice pour la démo, fxTrade pour le réel). Le token doit correspondre à l’environnement choisi.',
    fields: [
      { key: 'apiToken', label: 'Token API personnel', secret: true },
      { key: 'accountId', label: 'Identifiant de compte (optionnel)', secret: false, optional: true, placeholder: '001-001-1234567-001' },
    ],
  },
}

export function isCredentialBrokerId(value: unknown): value is CredentialBrokerId {
  return value === 'binance' || value === 'bybit' || value === 'oanda'
}

export function isCredentialEnvironment(value: unknown): value is CredentialEnvironment {
  return value === 'demo' || value === 'real'
}

export interface DiscoveredAccount {
  accountId: string
  label: string
  environment: CredentialEnvironment
  currency?: string
  balance?: number
  equity?: number
  freeMargin?: number
  usedMargin?: number
  floatingPnl?: number
  assets?: { asset: string; total: number }[]
  notes: string[]
  retrievedAt: string
}

export type ProviderTestResult =
  | { ok: true; message: string; permissions: string[]; accounts: DiscoveredAccount[] }
  | { ok: false; status: number; message: string; code: 'invalid_input' | 'auth_failed' | 'permission_refused' | 'provider_error' | 'network_error' | 'no_accounts' }

export function validateCredentialInput(
  brokerId: CredentialBrokerId,
  raw: unknown,
): { ok: true; value: Record<string, string> } | { ok: false; message: string } {
  const source = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {}
  const value: Record<string, string> = {}
  for (const field of CREDENTIAL_BROKERS[brokerId].fields) {
    const v = typeof source[field.key] === 'string' ? (source[field.key] as string).trim() : ''
    if (!v && !field.optional) {
      return { ok: false, message: `Le champ « ${field.label} » est obligatoire.` }
    }
    if (v) value[field.key] = v
  }
  if (brokerId === 'oanda' && value.accountId && !/^\d{3}-\d{3}-\d{6,8}-\d{3}$/.test(value.accountId)) {
    return { ok: false, message: 'Identifiant de compte OANDA invalide (format attendu : 001-001-1234567-001).' }
  }
  return { ok: true, value }
}

export function credentialKeyHint(brokerId: CredentialBrokerId, creds: Record<string, string>): string {
  const v = creds[CREDENTIAL_BROKERS[brokerId].hintField] ?? ''
  return v.length <= 4 ? '••••' : `••••${v.slice(-4)}`
}

