import { NextRequest, NextResponse } from 'next/server'
import { assertExecutionAuthorized } from '@/lib/broker/execution-guard'
import { getConnection, toPublicConnection } from '@/lib/broker/credential-store'
import { retestStoredConnection, vaultErrorResponse } from '@/lib/broker/credential-service'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** Re-runs the real provider check with the stored (decrypted server-side) credentials. */
export async function POST(request: NextRequest, { params }: { params: { id: string } }) {
  const auth = assertExecutionAuthorized(request, { requireSecret: true })
  if (!auth.ok) return NextResponse.json({ ok: false, message: auth.message }, { status: auth.status })

  const connection = await getConnection(params.id)
  if (!connection) return NextResponse.json({ ok: false, message: 'Connexion introuvable.' }, { status: 404 })

  try {
    const { result, connection: updated } = await retestStoredConnection(connection)
    if (!result.ok) {
      return NextResponse.json({ ok: false, code: result.code, message: result.message, connection: updated && toPublicConnection(updated) }, { status: 422 })
    }
    return NextResponse.json({ ok: true, message: result.message, connection: updated && toPublicConnection(updated) })
  } catch (error) {
    const vaultResponse = vaultErrorResponse(error)
    if (vaultResponse) return vaultResponse
    throw error
  }
}
