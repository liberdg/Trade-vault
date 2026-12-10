import { NextRequest, NextResponse } from 'next/server'
import { assertExecutionAuthorized } from '@/lib/broker/execution-guard'
import {
  CREDENTIAL_BROKERS,
  credentialKeyHint,
  isCredentialBrokerId,
  isCredentialEnvironment,
  testProviderCredentials,
  validateCredentialInput,
} from '@/lib/broker/credential-providers'
import { insertConnection, listConnections, toPublicConnection } from '@/lib/broker/credential-store'
import { encryptCredentials, vaultErrorResponse } from '@/lib/broker/credential-service'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** Lists saved connections. Secrets are never returned, only a masked key hint. */
export async function GET() {
  const connections = await listConnections()
  return NextResponse.json({ connections: connections.map(toPublicConnection) })
}

/**
 * Validates credentials against the provider with a real authenticated request.
 * Nothing is stored unless the provider accepts the credentials and the account read succeeds.
 */
export async function POST(request: NextRequest) {
  const auth = assertExecutionAuthorized(request, { requireSecret: true })
  if (!auth.ok) return NextResponse.json({ ok: false, code: 'unauthorized', message: auth.message }, { status: auth.status })

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ ok: false, code: 'invalid_input', message: 'Le corps de la requête doit être du JSON valide.' }, { status: 400 })
  }
  if (!isCredentialBrokerId(body.brokerId)) {
    return NextResponse.json({ ok: false, code: 'invalid_input', message: 'Fournisseur non pris en charge par la connexion par identifiants.' }, { status: 400 })
  }
  if (!isCredentialEnvironment(body.environment)) {
    return NextResponse.json({ ok: false, code: 'invalid_input', message: 'Environnement invalide : choisissez demo ou real.' }, { status: 400 })
  }
  const brokerId = body.brokerId
  const environment = body.environment
  const input = validateCredentialInput(brokerId, body.credentials)
  if (!input.ok) return NextResponse.json({ ok: false, code: 'invalid_input', message: input.message }, { status: 400 })

  const label = typeof body.label === 'string' && body.label.trim() ? body.label.trim().slice(0, 80) : `${CREDENTIAL_BROKERS[brokerId].name} ${environment}`

  const result = await testProviderCredentials(brokerId, environment, input.value)
  if (!result.ok) {
    const status = result.code === 'network_error' || result.code === 'provider_error' ? result.status : 422
    return NextResponse.json({ ok: false, code: result.code, message: result.message }, { status })
  }

  try {
    const now = new Date().toISOString()
    const connection = await insertConnection({
      brokerId,
      environment,
      label,
      keyHint: credentialKeyHint(brokerId, input.value),
      lastTestedAt: now,
      lastStatus: 'valid',
      lastMessage: result.message,
      permissions: result.permissions,
      accounts: result.accounts,
      importedAccountIds: [],
      encrypted: encryptCredentials(input.value),
    })
    return NextResponse.json({ ok: true, message: result.message, connection: toPublicConnection(connection) }, { status: 201 })
  } catch (error) {
    const vaultResponse = vaultErrorResponse(error)
    if (vaultResponse) return vaultResponse
    throw error
  }
}
