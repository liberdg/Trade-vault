import { NextResponse } from 'next/server'
import { CredentialVaultError, decryptSecret, encryptSecret, loadVaultKey } from '@/lib/security/credential-vault'
import {
  testProviderCredentials,
  type CredentialBrokerId,
  type CredentialEnvironment,
} from './credential-providers'
import { updateConnection, type StoredConnection } from './credential-store'

/** Maps vault/config failures to an explicit HTTP response without exposing key material. */
export function vaultErrorResponse(error: unknown): NextResponse | undefined {
  if (error instanceof CredentialVaultError) {
    const status = error.code === 'decrypt_failed' ? 500 : 503
    return NextResponse.json({ ok: false, code: error.code, message: error.message }, { status })
  }
  return undefined
}

export function encryptCredentials(creds: Record<string, string>) {
  return encryptSecret(JSON.stringify(creds), loadVaultKey())
}

export function decryptCredentials(connection: StoredConnection): Record<string, string> {
  const parsed = JSON.parse(decryptSecret(connection.encrypted, loadVaultKey()))
  return parsed && typeof parsed === 'object' ? parsed as Record<string, string> : {}
}

/**
 * Runs the real provider check for a stored connection and persists only the outcome.
 * Imported accounts are kept only if they are still returned by the provider.
 */
export async function retestStoredConnection(connection: StoredConnection) {
  const creds = decryptCredentials(connection)
  const result = await testProviderCredentials(
    connection.brokerId as CredentialBrokerId,
    connection.environment as CredentialEnvironment,
    creds,
  )
  const now = new Date().toISOString()
  const updated = await updateConnection(connection.id, current => {
    if (result.ok) {
      const ids = new Set(result.accounts.map(a => a.accountId))
      return {
        lastTestedAt: now,
        lastStatus: 'valid',
        lastMessage: result.message,
        permissions: result.permissions,
        accounts: result.accounts,
        importedAccountIds: current.importedAccountIds.filter(id => ids.has(id)),
      }
    }
    return { lastTestedAt: now, lastStatus: 'failed', lastMessage: result.message }
  })
  return { result, connection: updated }
}
